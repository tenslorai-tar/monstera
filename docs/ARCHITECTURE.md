# Monstera — Architecture (living law)

**Status:** in force. **Derived from:** `BUILD-PROMPT.md` Parts C, L and M.

This document is the **living law** of the project. `BUILD-PROMPT.md` is the
founding record and is never edited, but for the owner's one rewording of
2026-10-25 (the amendment log); where this document and the
founding record diverge, **this document wins**, and the amendment that created
the divergence names the founding clause it supersedes. `CLAUDE.md` is the
derived operational digest and is updated in the same commit as any amendment
that affects it.

## How this document changes (rule B4)

If a feature cannot be built by registering into one of the seams in §7 —
**stop**. Do not bend the seam in place.

1. Write an ADR in `docs/DECISIONS/` stating the gap, the options considered,
   the **rejected alternatives and why**, and the consequences.
2. Amend this document **in its own commit**, referencing the ADR.
3. Build the feature in a **separate** commit.

This ordering is the whole point: it keeps the architecture ahead of the
features instead of retrofitted underneath them. Architecture retrofitted under
features is the failure mode this project exists to avoid, and it never
announces itself — it arrives as one reasonable-looking exception.

---

## 1. Repository topology

An npm workspaces monorepo. The boundary rules below are enforced by ESLint
import restrictions and per-package `tsconfig.json` references, so a violation
is a **red build, not a review comment**.

```
monstera/
├── packages/
│   ├── shared/      branded types, geometry, Result type, pure utils
│   │                imports: nothing internal. Runs anywhere.
│   ├── contract/    THE IPC contract: every channel, command, query and event
│   │                defined once with zod schemas. Imports: shared only.
│   ├── kernel/      the headless document engine: DocumentService, CommandBus,
│   │                engine adapters (MuPDF, PDFium, @cantoo/pdf-lib), undo log, save
│   │                pipeline, OCR, export, text-edit. Node-only.
│   │                Imports: shared, contract. NEVER Electron, NEVER React.
│   ├── ui/          the React app: components, per-document stores, registries,
│   │                PDF.js presentation. Browser-only.
│   │                Imports: shared, contract. NEVER kernel, NEVER Node.
│   ├── nodemode/    code that runs in NODE MODE and is not the document engine:
│                    the engine host's reader thread and what it needs. The
│                    Electron binary may be the runtime; Electron's APIs are not
│                    there. Imports: shared, contract. NEVER Electron.
│   └── testing/     fixture corpus, proof harness, esbuild bundling helpers,
│                    browser shim.
├── apps/
│   └── desktop/     Electron shell: main entry, preload, window/menu, utility
│                    process hosts, generated IPC registration, packaging.
│                    The ONLY package that imports Electron.
├── scripts/         provisioning (binary downloads, fixtures), git hooks,
│                    release tooling. Plain .mjs — see §1.1.
├── native/          C SOURCE we compile ourselves. `mupdf-shim/` is the flat C
│                    ABI over MuPDF (ADR-0010); `cff-poc/` is a security
│                    reproduction harness. No TypeScript and no npm package, so
│                    it sits outside every tsconfig and every ESLint boundary
│                    rule — the compiler is the only thing checking it, which is
│                    why the fz_var rule is written into the file header rather
│                    than left to a linter that does not run here. Build output
│                    goes to `native/*/out/` and is gitignored. Only the kernel,
│                    through its one typed adapter module, may load what this
│                    produces.
├── assets/          brand source artwork. `assets/brand/` holds the master the
│                    icons are generated from; `npm run brand:check` fails if
│                    the generated set has drifted from it.
└── docs/            ARCHITECTURE.md (this file), FEATURES.md, UI-GUIDE.md,
                     JOURNAL.md, DECISIONS/
```

**Why the kernel may not import Electron.** It is not aesthetic. It means the
entire document pipeline is unit-testable in milliseconds in CI, reusable for a
future CLI, and legible to reviewers as a library. A test that must fake
`DOMMatrix` or a window bridge just to exercise a save is evidence the boundary
is wrong — fix the boundary, not the test.

**And that sentence is why `packages/nodemode` exists rather than one more file
in the kernel** ([ADR-0024](DECISIONS/0024-execution-mode-is-a-placement-axis.md)).

**Placement has TWO axes, and this map states both.** The tree above classifies
by what a package is **about**. The second axis is which runtime mode a module
executes in, and it is not derivable from the first:

| the module runs | it lives |
|---|---|
| inside Electron, with Electron's APIs available | `apps/desktop/` |
| in **Node mode** — the Electron binary may be the runtime, but Electron's APIs are absent | outside `apps/desktop/`; in `packages/nodemode` where its subject is not the document engine |
| under `node` directly, as tooling | `scripts/` |

Harness and probe files are in scope by the same test — which mode they run in,
not that they are harnesses.

The axis is stated because this is the point where the two answers can disagree:
the engine host's reader is Win32 pipe plumbing **for the shell** that executes
**where the shell's API surface does not exist**. Invariant 26 records four
failures of `apps/desktop/src/` as a proxy for *runs inside Electron*, and a
module whose subject and mode disagree is the case a one-axis map cannot place.
Putting a Windows-only reader in `packages/kernel` would satisfy the mode and
break the paragraph above — a package that cannot be exercised without a
platform, which is the boundary decaying by one reasonable-looking exception.

**A package's public surface exports no value whose module graph binds a native
library** ([ADR-0026](DECISIONS/0026-a-declaration-is-not-an-implementation.md)).
Importing `@monstera/kernel` cannot load native code. The engine adapters are
reached through an explicit subpath — `@monstera/kernel/engine` — and only from
the process that runs them.

This is what makes invariant 20 a property of the module graph rather than a
rule about where people put `import` statements. Measured 2026-08-27: loading
the kernel's barrel in a bare Node process cost **+41.7 MB** over bare, against
`+46.0 MB` for the adapter itself — so the barrel was loading it, and `main`
paid that at startup while §9.17 argues `main`'s budget from *"main holds
canonical bytes and never parses"*.

**A subpath rather than a rule, because the rule was already there and had
failed.** The same exposure reached `main`'s measured baseline through
`import { type X } from './documentCommands.js'`, whose emitted form is
`import {}` — in a file whose own header documents that exact trap, one commit
after it was written. A barrel with nothing native behind it has no accidental
route left; an import that must name `/engine` is a cost somebody chose.

The corollary is §3's: a **declaration** of what a command is must not drag in
the **implementation** that performs it, or every consumer that wanted routing
gets an engine.

### 1.1 The bootstrap layer is plain JavaScript, deliberately

`scripts/` is written as `.mjs` with `// @ts-check` and JSDoc types, not as
TypeScript, while everything in `packages/` and `apps/` is TypeScript under
B7's strict settings.

The boundary is principled rather than convenient: `scripts/` contains the code
that runs **before dependencies exist** — the git hooks that gate the very first
commit, and the provisioning that installs the toolchain. Code responsible for
installing a toolchain cannot depend on that toolchain being installed. It is
still type-checked in CI via `checkJs`, so it is not an escape from B7's
substance, only from its build step.

---

## 2. Process topology and document ownership

```
┌─ main (apps/desktop + kernel) ─────────────────────────────┐
│  DocumentService   ← owns every open document              │
│  CommandBus        ← the only mutation entry point         │
│  CapabilityRegistry← mints FileHandles; renderer never     │
│                      sees a filesystem path                │
│  Services: Update, Engagement, Ai, Ocr, Export, Print,     │
│            NativeBins, Settings(main-side), Logs           │
└────────────────────────────────────────────────────────────┘
     │ generated typed IPC            │ typed host contract, over a
     │                                │ DACL'd named pipe
     ▼                                ▼
┌─ renderer (sandboxed) ──────┐  ┌─ contained: mupdfHost ───┐
│  React, per-doc view state  │  │  MuPDF native, via koffi │
│  PDF.js — presentation ONLY │  │  behind a flat-C shim.   │
│  No Node, no fs, no paths   │  │  NO in-main fallback —   │
└─────────────────────────────┘  │  native faults are       │
                                 │  uncatchable (L20)       │
                                 └──────────────────────────┘
                                 ┌─ contained: pdfiumHost ──┐
                                 │  PDFium via koffi FFI    │
                                 │  NO in-main fallback —   │
                                 │  native faults are       │
                                 │  uncatchable             │
                                 └──────────────────────────┘
```

**The engine hosts are processes this application creates, not Electron utility
processes** ([ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)).
`CreateProcessW` with `PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES` and an
AppContainer SID, running `process.execPath` under `ELECTRON_RUN_AS_NODE=1` — the
same runtime, so nothing new ships.

The reason is invariant 25 and not preference: **a LowBox process cannot be
created by `utilityProcess.fork`**, so the creation route is where two of the
four containment properties live. Measured — a contained host is refused a file
it was not handed through `CreateFileW` itself (`ERROR_ACCESS_DENIED`, the call
Node's permission model cannot reach) and refused a **loopback** connection,
while koffi, the shim and a document it *was* handed all still work.

What this gives up is plumbing and is enumerated in the ADR: a `MessagePort`
becomes a named pipe carrying the host contract — which had to be DACL'd for the
container either way — while the job object is one main already assigns against
the child's pid, and `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` outlives main dying
badly rather than only main exiting cleanly. **The host body lives in
`packages/kernel`**, where naming Electron is already a red build, for the reason
in §9.26.

**A HOST REACHES ITS PIPE BEFORE IT LOADS ITS HANDLERS**
([ADR-0251](DECISIONS/0251-a-host-reaches-its-pipe-before-it-loads-its-handlers.md),
2026-10-17). Each entry binds its engine, connects, and only then imports the
module that composes its channels and handlers, so `main`'s ten-second connect
bound covers the runtime's start, the bind and the connect, and never the load of
the module graph (293 files for the MuPDF host, measured 2026-10-17). The bind
stays before the connect, so a library Windows will not load is still *could not
start* and never a death.

**ONE HOST BODY, PARAMETERISED BY ENGINE — never a second copy of it**
(amended 2026-09-08, ahead of `pdfiumHost`). The diagram above has shown two
contained hosts since Stage 0 and the body serving them is one implementation:
`hostBody` is generic over the writer of record it runs, each **entry** binds
exactly one engine, and a host that does not is unrepresentable rather than
discouraged.

**IT IS A DESCRIPTION AGAIN, as of 2026-09-09, and the specification note that
stood here is spent.** This paragraph read *"that sentence is a specification and
not a description"* because `hostBody.ts` took `CommandExecution<'mupdf'>` and
was generic over nothing — the amendment having been written ahead of
`pdfiumHost`, which is what B4 asks for. It was built: `startEngineHost` is
`<TMap extends ChannelMap>` and takes a channel set with its handlers, the MuPDF
binding moved to `engineHandlers.ts`, and `pdfiumHandlers.ts` is the second
composition through the same body.

**The correction was overdue by a full range, and that is the finding rather than
the fix** (audit of `63f10be..HEAD`, 2026-09-10). No commit in the range that
generalised the body opened this file, so the sentence saying it was *not* done
survived the doing of it — item 7's own stated hole, *a document can be falsified
by a commit that never touches it*. `CLAUDE.md` carried the same claim and is
corrected in the same commit. What makes it findable next time is cheap and is
the compensation now written down: **a paragraph whose subject is a symbol is
swept by grepping for the symbol**, and `hostBody.ts` appears in both documents.

**And its SIZE is now smaller than when it was written**
([ADR-0047](DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md)).
PDFium's writer holds no session between commands, so of the five mechanisms
listed below as too costly to duplicate, the **session table** is not among what
a PDFium host needs at all — it serves the seven engine-agnostic channels plus
its own reads. The argument for one body is unchanged; the work it names is
less than it was.

The alternative is the pathology B3 exists to forbid, and it is the one that
arrives by itself: a second host is *the first host with a different import*, so
copying it is the cheapest edit at the moment somebody needs one. What that
would duplicate is not plumbing — it is the pipe framing, the startup
containment check, the session table, the failure classification and the
shutdown ordering, five mechanisms whose second copies would agree with the
first until one of them was fixed.

Three things follow, and each is a property the type system already carries for
one engine:

- **The command schema a host accepts is DERIVED per engine**, from the routing
  table, filtered to the kinds routed to that writer. `CommandExecution<W>`
  binds the accepted kinds to `KindsRoutedTo<W>`, so a command routed elsewhere
  arriving at a host is a compile error rather than a native library handed a
  pointer where bytes were expected — which is what it was before Stage 4
  narrowed the schema, inside the process invariant 25 assumes is hostile.
- **Each host has its own channel set**, in `packages/kernel` for
  [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
  Decision 11's reason, because the payload schemas differ by construction.
- **The containment is one problem and not two.** Both hosts contain a *native*
  parser reached through koffi ([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md),
  corrected 2026-09-08), so invariant 25's four properties are established the
  same way for both. This paragraph could not have been written before that
  decision: a process containing a WASM sandbox and one containing a native
  parser are not the same containment problem, and the generalisation would have
  been over two different kinds of thing.
- **A third host contains pure JavaScript, and its containment is established the
  same way** ([ADR-0060](DECISIONS/0060-an-imported-source-is-parsed-in-a-contained-host-that-holds-no-document.md),
  2026-09-13). The compose host parses a file picked for import with `markdown-it`
  and composes with `@cantoo/pdf-lib`, and binds no native library. Invariant 25's
  four properties belong to the token and the job object, not to what the process
  runs, so the mechanism is unchanged. *Both hosts* in the bullet above means the
  two writer hosts, which is all it meant when it was written. The compose host is
  not a writer: it takes the probe and a granted area's `open` and `close`, and is
  asked none of `apply`, `capture` or `invert`, which carry a writer's command
  union.
- **A fourth host reads the font catalogue and keeps it, and holds no document**
  ([ADR-0293](DECISIONS/0293-the-font-catalogue-is-read-once-by-a-host-that-holds-no-document-and-kept.md),
  2026-11-12). The `catalogue` host is the same body as the compose host is, with its
  own principal and containment verdict; it owes the probe, a granted area's `open`
  and `close`, and `engine/keep-catalogue`. `main` hands it the two font folders and
  ADR-0237's fingerprint; it writes the file into its own session area, and `main`
  copies it by name into a kept area that no host may write and the hosts that set
  text may read, never parsing it (ADR-0293's correction of 2026-11-12). Each of
  those hosts loads it on first need, checked against a schema and against the
  folders it was itself handed. `main` names the area to the hosts as soon as the
  catalogue host starts, and a host whose file is not there yet waits for it
  rather than reading the folders beside that host; it reads the folders itself
  where the file is refused, where `main` leaves its marker that none will come,
  or where the wait runs out (ADR-0293's correction of 2026-11-15).

**Two things the paragraph above left unstated, and a second host cannot be
built without either** ([ADR-0048](DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md),
2026-09-09).

**A host's reader set is its own engine's.** The forty-three channels split
**six engine-agnostic** — `probe-containment`, `open`, `close`, `apply`,
`capture`, `invert` — one that belongs to the **live-session shape**,
`serialise`, and **thirty-six MuPDF document-model reads**:
`page-geometry`, `page-text`, `page-links`, `link-address`, `page-fills`, `scan-tables`, `page-adjustment`,
`page-rewrite`, `word-boxes`, `ocr-page`, `destinations`, `layers`, `fonts`, `pageMarks`,
`annotations`, `annotation-records`, `annotation-words`, `form-fields`, `field-properties`, `form-import-plan`,
`annotation-import-plan`, `exportFormData`, `exportAnnotations`, `flat-fields`, `duplicate-pages`, `extract`,
`applyPdfLib`, `apply-file`, `prepareSignature`, `snapshotRegion`, `pageImage`, `word`,
`signatures`, `signatures-kept`, `page-barcodes`, `accessibility-check`. **A second engine owes none of the
thirty-six.**
`applyPdfLib` joined on 2026-09-29
([ADR-0121](DECISIONS/0121-main-never-holds-two-images.md) Decision 3): pdf-lib runs on this session's own
serialise, in the process that holds it, and writes its result to the output directory — which is `extract`'s
reason, with a spec in it.
`page-fills` joined on 2026-09-21 with the Excel row's cell backgrounds: a page's filled shapes,
which main joins to the table read's cells. `annotation-records` joined the same day with the
annotation clipboard's copy, which reads the
interchange's entries for named marks and hands them to main. `signatures` joined on
2026-09-12 with D7's verification row, `pageImage` on 2026-09-14 with D10's
page-images row, `page-barcodes` on 2026-09-17 with D10's barcode row
([ADR-0076](DECISIONS/0076-barcodes-are-zxing-cpps-read-in-the-engine-host-written-for-the-place-image-command.md)),
`exportAnnotations` the same day with D8's annotation import/export row
([ADR-0077](DECISIONS/0077-annotations-are-exchanged-as-dictionary-entries-in-user-space.md)),
and `accessibility-check` with D8's accessibility check
([ADR-0078](DECISIONS/0078-the-accessibility-check-is-pdf-ua-object-rules-and-names-what-it-cannot-see.md)).
This paragraph said *twenty* and *thirteen* until the audit of
`622f794..4971b60`, and *twenty-one* and *fourteen* until the audit of
`4971b60..09e0f74`, and *twenty-five* and *eighteen* until 2026-09-21, and *twenty-six* and
*nineteen* until `page-fills` later that day, and *twenty-seven* and *twenty* until `applyPdfLib` — each time the change that
added the channel updated it in the same commit — the names `coreChannels.test.ts` holds as a
literal, which is what reddened first. **It then said *twenty-eight* and *twenty-one* while fifteen more reads
landed without opening it** (finding SSSSSSS-19, corrected 2026-10-17 from the test's literal): the literal reddens
when a channel is added, and this paragraph does not, so the habit above held only while somebody remembered it.

**`ocr-page` is the thirteenth, added 2026-09-11 with D6 row 2, and it arrived
while this paragraph said twelve** — the count and the list were both written
before it and neither commit that added the channel opened this section, which is
item 7's hole rather than an oversight (finding FFFFFF-3). It is one of MuPDF's
reads on the same test this paragraph applies to everything else: recognition
consumes a bitmap **this engine produced, in the process that produced it**, so a
second engine owes it nothing. `coreChannels.test.ts` is where the split is
asserted, and its own comment cites this paragraph — a citation that resolved to a
section saying something else for the length of a range. They are MuPDF's model, answered by MuPDF's host, which is not
going away; a second host that declared them and stubbed them would be a
process answering questions with nothing behind it, and one that implemented
them would be a second reading of a model this package already has one reader
for (B3a). `EngineChannelsFor<W>` is where that is said — main's PDFium client
**cannot express** `engine/annotations` — and the runtime still terminates on
an undeclared channel, because a compile-time property says nothing about what
arrives on a socket from a process invariant 25 assumes is hostile.

**What a host holds between commands is a granted AREA**, and a document
session is what a *live-session* engine adds to it. The two directories are
held against the session id deliberately, and `HostSession`'s own comment is
the reason: *a `serialise` that carried a directory would be a channel through
which a confused main could redirect the document's bytes on every save.* A
byte-image host holds no parse between commands (ADR-0047), and the obvious
reading — that it therefore needs no table and can take its directories per
call — is exactly the shape that sentence refuses. So the entry generalises to
the pair main already names `SessionArea`, and **a byte-image host's
`engine/open` **registers a granted area and parses nothing**, because at that
moment there is no document: its area is a transfer buffer whose lifetime is the
host's, and every call mints a fresh file name inside it.

> **This read *parses once and discards it, so `open-failed` means the same
> thing from both hosts* until later the same day**, and writing main's side of
> the call withdrew it (ADR-0048's correction). Two independent reasons, either
> sufficient. A per-document open mints a per-document id and **main has nowhere
> to keep one**: `CommandBus` hands a byte-image writer the document's *bytes*
> (since ADR-0171's addendum, with the key that opens them), which carry no
> identity, and `SessionsByWriter`'s slot is typed the same way —
> ADR-0039 spent a decision removing identity from there. And `open-failed`
> does not mean the same thing to main anyway: an engine session that cannot be
> created **poisons the document** (ADR-0023 Decision 9a), which is right for the
> engine the document is read through and wrong for one that is only needed to
> edit. A document PDFium cannot parse now fails the call that needed it, at the
> moment the engine is wanted.

**And the differences between the two hosts belong to the writer SHAPE rather
than to either engine.** `coreEngineChannels` takes an engine's three command
schemas and one **wire shape** — a constant per `writerShapes` entry, not a set
of fields each engine fills in — so a third engine of either shape takes the
matching constant and supplies its commands. That is Decision 1's rule about a
channel's *answer* applied to the whole wire, and it is `writerShapes` reaching
the protocol, which is where a declaration table that decides behaviour ought to
reach.

**And a second engine owes its own AppContainer profile**, which is the third
thing ADR-0048 did not name and its correction of the same day adds. Two hosts
created from one profile moniker carry one SID, and `hostSessionDirectoryDacl`
grants that SID — so each would read and write the other's granted areas, and
*a breach of one engine would then hold the other's documents* would be true of
two processes as surely as of one. The separation is in the principal, never in
the process count.

**`engine/serialise` is the live-session shape's channel and a byte-image host
does not owe it.** Its meaning is *hand back what you are holding*, and holding
is what ADR-0047 removed; a byte-image `engine/apply` writes its result into the
granted output directory and answers a count, which is that channel's own result
schema, **and the characters it drew as boxes** (at most 64 and a count past
them, required and empty when there is none,
[ADR-0174](DECISIONS/0174-a-pdfium-apply-answers-the-characters-it-drew-as-boxes.md)):
only the apply knows what it drew, so the person is told from its answer, and
`document.execute` answers the same list. `CommandExecution<W>` had already declared the asymmetry — `apply`
returns a `ByteImage` for a byte-image writer and nothing for a live-session one
— so **a channel is engine-agnostic when its ANSWER means the same thing, not
when every engine can be asked it.** The input and output file **names** ride on
`apply`, `capture` and `invert` for a byte-image engine only, supplied through
the schema set an engine hands `coreEngineChannels`: names inside directories
the area already grants, never places, so a live-session client cannot name an
output file and a byte-image one cannot omit it.

**Renderer hardening (non-negotiable).** `sandbox: true`,
`contextIsolation: true`, `nodeIntegration: false`, CSP set — **the exact
directive list is invariant 27**, not a note — deny-all permissions except
media, navigation locked, popups denied. **The policy is delivered on every
response, the PDF.js worker's included**, because the renderer is served from
the application's own scheme, `monstera://app/`, whose handler is the one writer
of the header (amended 2026-11-17,
[ADR-0296](DECISIONS/0296-the-renderer-is-served-from-its-own-scheme-and-a-picture-is-never-dropped-silently.md)).
Loaded from `file://`, the worker's scripts never passed the session's header
hook, and the worker that parses every document ran with no policy.

**Main owns the document.** The renderer holds an opaque branded `DocId` and a
monotonic `DocVersion`. Per document, `DocumentService` owns: canonical bytes,
the command log and checkpoints, and the originating `FileHandle`. **The engine
session is owned by the engine session supervisor**, whose per-document entry
has the same lifetime as the record — `DocumentService` is the only component
that knows a record ended, and it hands the supervisor that fact through
`DocumentTeardown` rather than the supervisor watching for it.

> **AMENDED 2026-08-28, and the amendment is LATE.** This sentence read
> *"canonical bytes, **lazily-created engine handles** (invalidated together on
> any mutation), the command log and checkpoints, and the originating
> `FileHandle`"*, and the handles clause became false when
> [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
> Decision 9 put the sessions on the supervisor — *"the supervisor holds a
> single per-document entry … precisely so the count and the sessions cannot
> acquire separate owners"*.
>
> **The move was forced and correct.** `DocumentService` is in `packages/kernel`
> and cannot create a remote session: that needs Win32 and a pipe, which the
> kernel may not name. What was missed is that Decision 9 **amended nothing**.
> Its opening paragraph quotes this sentence and checks it — deliberately and
> explicitly — for the **lifetime** clause only, concludes *"session lifetime
> needs no amendment"*, and is right about lifetime. Ownership travelled with
> the sessions and no document said so.
>
> Recorded as finding KKKK-5. The general shape is worth more than the instance:
> **a four-clause sentence checked for one clause is three unchecked claims**,
> and the check that was run is what makes the other three feel examined. Nothing
> could have caught it — no range ever changed both this sentence and the code
> that refuted it, so no range-scoped sweep could reach it, and the citation
> pointed at a document that says the opposite, which resolves and therefore
> passes every link check (UU-1).

**Engine handles are disposable, and their lifetime is not the document's.**
MuPDF reclaims a page's object graph only when the document is closed, and
releasing pages as they scroll out of view does not help — measured, a session
that visits pages grows **linearly** and never falls. So the handle is treated as
a **cache that can be thrown away and rebuilt**, not as the document.

Rebuilding costs a close plus an open plus re-reading whatever the user is
looking at, and it returns memory to the open-cost floor. It is safe because the
truth lives in main: canonical bytes plus the command log — **and a rebuild is
only safe once reopening replays that log, which it does not yet do.**

**Reopening replays the log, and it does now** (corrected 2026-09-01, when
nothing did; built 2026-09-27,
[ADR-0115](DECISIONS/0115-a-rebuilt-session-replays-what-the-image-does-not-hold.md)).
Invariant 22's condition is that no mutation exists **only** on the handle, which
the log satisfies, and the *recovery* that makes the condition useful is the
replay. A session rebuilt after a host death
([ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9c)
opens on the canonical image and re-applies, in order, the applied entries the
image does not hold, each as its declared replay mode says (§3a): the command
again for `reapply-intent`, the command the bus holds beside its entry for
`reapply-held-intent`, the stored value for `stored-effect`; a `stored-result`
entry is never in that set, because its writer replaces the image and moves the
base past it.

**Still refusing, and stale:** `DocumentService.recycle`, invariant 22's optional
capability, refuses a document whose log holds entries, and its refusal still
says nothing replays the log. That guard predates ADR-0115; it is recorded here
as a finding, corrected 2026-10-05, rather than removed under a documentation
change.

That safety is conditional, and the condition is a requirement on every command
(invariant 22): **no mutation may exist only on the handle.** Measured directly —
an unsaved rotation is gone after close and reopen, and comes back only by
replaying the command. A command that cannot be replayed cannot be issued.

This is the same mechanism as the kill-and-restart response to a host memory
breach (§9.17) and as the failed-save recovery path (§9.18); one recovery route,
reached three ways. **No memory limit or recycling schedule is stated here** —
the containment budget already decides when, and a second number would be a
second policy for one concern.

But `DocumentService` must be able to recycle a handle at a **deliberately
chosen moment**, not only under memory pressure. Memory pressure arrives when
the user is scrolling, and rebuilding costs re-reading the current page —
measured at 1.65 s on a two-million-object document, which is precisely the
freeze recycling exists to avoid. So recycling is an operation the service
offers, callable when nothing is waiting on it. **Which moments those are is
left open**, to be chosen against real usage rather than guessed now; the
requirement is only that the capability exists and is not wired solely to a
pressure trigger.

**What crosses, and how often.** The renderer receives a **view model** (page
count, page sizes and transforms, annotations, form fields, outline — structured
data, bounded size) and **no document bytes at all until it asks for them**. It
holds the document's byte **length** and reads ranges: PDF.js is driven through a
`PDFDataRangeTransport` whose `requestDataRange(begin, end)` is a query, answered
by main out of the canonical image it already holds
([ADR-0031](DECISIONS/0031-the-renderer-reads-the-document-by-demand-paged-ranges.md)).
**Any design where payload size scales with document size per operation is
wrong** (invariant L11), and this satisfies L11 more strongly than a snapshot
did: payload scales with what is actually **read**, not with the document and not
with the version. Measured 2026-08-29 on `perf-image-200mb.pdf` — 7,779,129 bytes
of 209,105,721 cross to open the document and produce page 1, **3.72%**.

**A transport is bound to one `DocVersion` and main refuses a range for any
other.** Byte offsets mean nothing outside the version that produced them, so
answering a stale offset out of new bytes would assemble a document from two
versions — a corruption with no symptom where it happens. The renderer rebuilds
the transport on a bump; the old "bytes cross once per version" cadence survives
as an **invalidation** rather than as a transfer.

**Mutations are commands.** `doc.command` with `{docId, command}`, handled in
main, validated at the boundary, routed to the writer of record, bumping
`DocVersion` and answering with the **version and the byte length** that describe
the document it left behind. `deletePages([3,5])` is bytes of intent regardless
of file size.

**The view model is a QUERY, scoped to the pages the renderer draws**
([ADR-0032](DECISIONS/0032-the-view-model-is-a-scoped-query.md)). A command's
answer says the renderer's view is stale; `document.viewModel({docId, pages})`
is how it stops being stale, answering `{version, pageCount, rotations}` for the
pages it named. One rotation per page scales with the document, so an unscoped
read is correct once — at open — and becomes L11's defect the moment anything
re-reads it, which a renderer must do after every command.

**EVERY COMMAND DECLARES HOW ITS EFFECT REACHES THE SCREEN — amended 2026-09-18**
([ADR-0084](DECISIONS/0084-a-command-the-view-model-cannot-express-refreshes-the-image.md)).
A live-session mutation lands in the engine session, so `document.readRange`
serves main's canonical image, which the command did not touch (measured
2026-08-30, and again 2026-09-18 as a merge and a delete that were right on disk
and not on screen). The view model carries the one effect those bytes cannot:
rotation, where §3.2's *"PDF.js is never a source of truth. It renders"* lets the
kernel overrule the parser. **Everything else PDF.js draws from the bytes** —
page order and count, boxes, content, annotations' appearances, form values — so
a declaration names `'view-model'`, `'image'` or `'nothing-drawn'`, and after
`execute`, `undo` or `redo` of an `'image'` command main's canonical image is the
session's bytes, taken inside the lane before the version moves. This paragraph
read *"a live-session mutation reaches the screen through the view model"* until
then, which was true of `rotatePages` and of nothing built after it.

**A BYTE-IMAGE mutation reaches it through the bytes, and must**
([ADR-0039](DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
Drawn content — a watermark, a header, a Bates number — is not a page transform
and there is no honest way to put it in a view model carrying rotations. A
byte-image writer's `apply` **returns** the new image, so it is already in main
when the decision is made, and the record's image is replaced with it. The
serialise that produces its *input* is the one `CommandBus.execute` already
performs for every entry recorded as `terminal`, which every content command is.
The refresh ADR-0032 rejected was one per command, on a path that performed
none; this is none per command, on a path that already performed one.

**AND PDFIUM IS ONE OF THEM — amended 2026-09-09**
([ADR-0047](DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md)).
`writerShapes` declared `pdfium: 'live-session'` from Stage 0 with nothing
behind it. **An in-place text edit is a byte-image command**, and the reason is
the paragraph above rather than a cost: replaced text is no more expressible in
a view model carrying rotations than a watermark is, so a live-session PDFium
edit would be correct, undoable, savable and **unseen**. Making it visible means
the bytes become main's image — which is exactly what a byte-image command does.

**What a live session WOULD save is the input half, and it is bounded.**
`#sessionFor` obtains a byte-image session from `ByteImageAccess.current`, a
full serialise, on every such command — and for an *invertible* one, which a
text replacement is, that serialise is not a checkpoint the bus was taking
anyway. Roughly 60 ms of 190 on a 997 KB document. It is **available inside this
shape**: `adopt` makes the new bytes main's canonical image, so after a
byte-image command that image *is* the document's current bytes and the
re-serialise reproduces them. That branch is **owed** and must never be taken
after a live-session command, where main's image is genuinely stale (OOOOO-1).
What the live session costs instead is not a number — the *which bytes win*
rule, a session table inside a contained host, and staleness in both
directions.

What it would have cost is written down and was **already queued against this
moment**: `savePipeline.ts` records that *two live-session writers each return
the whole document from `serialise`, and nothing in the law says which bytes
win*, and ADR-0039 Decision 2a names PDFium in Stage 5 as the day that fires. A
writer holding nothing between commands cannot hold a competing opinion, so the
question stays **unaskable** rather than being answered under a feature.

**And an edit generates content ONCE PER COMMAND.** Measured
(`npm run proof:editcost`): `FPDFText_SetText` is flat at 0.007–0.029 ms while
`FPDFPage_GenerateContent` after a set runs 0.17 ms on 3 KB to 29.18 ms on
997 KB, and tracks the **document's content** rather than the edited page — 500
pages of one line costs 12.54 ms against 500 of forty at 29.18, and 50 pages of
four hundred costs 23.93 with a tenth of the pages. Forty replacements on one
page cost **199.6 ms** regenerating per call against **14.6 ms** regenerating
once. So generation belongs to the command, which is §4's removal rule one
operation along, and for the same reason: a document-level operation performed
once per small edit.

**AND GENERATION DROPS AN INLINE IMAGE, so the MuPDF host prepares PDFium's
input — amended 2026-09-30**
([ADR-0126](DECISIONS/0126-a-pdfium-command-is-handed-its-pages-with-inline-images-made-xobjects.md)).
`CPDF_PageContentGenerator::ProcessImage` returns early for an image that
`IsInline()`, so a regenerated page is saved without its `BI … EI` pictures.
Measured by `pdfiumImageKeep.mjs`: of five picture shapes, only the inline one
was lost. PDFium's public API can neither tell an inline image apart nor turn one
into an XObject: `SetBitmap` and `LoadJpegFileInline` refill the same image and
keep its flag, which `pdfiumInlineConvert.mjs` measured on three shapes. MuPDF's
interpreter reads inline images, so **before a PDFium command's `apply` or
`invert`, the compose host rewrites each `BI … EI` on the pages the command
regenerates into an image XObject and `/Name Do` at the same place in the
content stream**. That place is what keeps the picture's clip, colour and
drawing order. The compose host is the host that holds no document and already
runs MuPDF's image rewriter for Optimize. The call is bytes to bytes on its
granted area, and main copies the result file to file into PDFium's snapshot
directory, so `main` never holds it beside the image (ADR-0121). When a page
holds no inline image, the call writes nothing and PDFium is handed the image
unchanged. Anything short of a rewrite runs the edit anyway and writes an
`inline-images-left` line to the log. So a PDFium command now has one dependency
on the compose host, and `regeneratedBy` is the one statement of which pages a
command regenerates.

**A READER's session is not this rule's business.** HD render rasterises through
PDFium and wants a session that outlives a call; a read-only session recycled
when the version moves cannot answer `serialise` and is not the two-writers
question.

**AND A REMOVAL'S PURPOSE IS CARRIED BY THE SESSION, NOT BY THAT CALL.**
`EngineWriter.serialise(session)` takes no mode
([ADR-0045](DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md)).
A command declares `purpose: 'ordinary' | 'removal'`, and the adapter that owns
the session records that a removal was applied to it and maps that to its
engine's write options from then on. **Since 2026-10-03 both purposes collect**
([ADR-0151](DECISIONS/0151-every-full-save-collects-and-a-deleted-page-takes-its-fields.md)):
MuPDF's plain save wrote every object in the cross-reference table, so a
deleted page, a deleted field and its answer stayed in the file. What the
removal still decides is that no prior revision is kept and that the next save
keeps no backup. There is no default and no setting, which is §4's rule kept
rather than restated.

The reason it is state and not a parameter is measured rather than stylistic. A
live-session command produces no bytes of its own — `CommandBus.execute`
serialises **before** apply, to mint the checkpoint — and MuPDF collects only at
write time, with no in-session equivalent. So the objects a removal unlinks sit
in the session until it closes, and a parameter would have to be supplied
correctly by the next checkpoint, the save flush, save-a-copy, extract and
export: one rule five callers apply, where state on the owning adapter is one
place that cannot be forgotten (B5). Nothing about the purpose crosses to the
engine host, because the session it describes is already there.

**Reads are queries.** `getPageText`, `findText`, `getStyledRuns` and friends
are served from cached engine handles. The renderer never ships a whole document
to ask a question about it.

**FileHandles.** `CapabilityRegistry` mints an unguessable handle wherever the
*user* or the *app* produces a path — dialogs, drag-drop, argv, file
association, app-created temp files. Every path-consuming operation takes a
handle; **a string path in a renderer-facing type is a compile error.** The
rejected alternative, a runtime path-allowlist check, fails open at every
handler that forgets to call it; a handle design makes that omission
unrepresentable (B5). A persistence layer re-mints handles for Recent Files.

---

## 3. Engines and the writer-of-record matrix

Four engines, each covering a gap the others cannot. **The law is who *writes*.**
MuPDF is the structural writer of record. Nothing is ever written by one engine
and re-read for truth by another.

**MuPDF runs in the contained `mupdfHost` process this application creates**
(§2, [ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)), and
never by spawning `mutool`. `DocumentService` holds a **document handle** across
mutations, which is the difference between a mutation costing 0.004 ms and
costing seconds ([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md)).

**HOW it is reached: natively, through koffi — BUILT 2026-09-30**
([ADR-0124](DECISIONS/0124-mupdfs-own-bindings-compiled-native-are-the-shims-abi.md)).
The decision was taken on 2026-09-08 — native, both engines, koffi — against the
WASM reach the product then had, with its 2 GB cap and whole-file copy
([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md), corrected that
date, which carries the founding-record clauses the ruling was taken against).

What was built is MuPDF's own binding rather than a second one. The kernel's MuPDF
calls are the object model of MuPDF's `platform/wasm/lib/mupdf.ts`, written over
the flat-C exports of `mupdf.c` in the same source tree — the npm package is built
from exactly those two files. That C is generated into `monstera_mupdf`
(`scripts/provision/mupdfGlue.mjs`), with a wrapper per export that ends MuPDF's
unwind inside the DLL, and the object model runs in `mupdfRaw.ts` with memory
reached through the shim's accessors. Four exports are withheld: MuPDF's
JavaScript switch (invariant 24), its format-string writer dispatcher
(invariant 23), font subsetting, the path to a memory overwrite no release
fixes, and change-history validation, the one door to the signature-locking
double free of DEBIAN-CVE-2026-112036 (`docs/security/engine-advisories.json`);
the shim build's export scan refuses a DLL carrying any of them. **No kernel module imports the WASM package**
(`npm run proof:enginesurface`: 0 importers, every one of the 536 exports the
object model calls present in the DLL), and it is not in what ships. The shim
builds on Windows through MuPDF's MSVC solution and on Linux through its
Makefile, so the kernel's engine tests run natively on both CI legs.

The library is bound where its path is known and never in `main`: each engine
host takes it as its second argument from the native-components resolver
(ADR-0122), tests take it from `vitest.config.mjs`, and scripts from
`scripts/lib/nativeEngine.mjs` — all three through `shimPath`, the one resolver.

**WHERE that engine is instantiated is a separate question, and it is answered:
the contained host, never `main`.** Measured 2026-09-08 by an observed run
(`scripts/research/engineReach.mjs`, the JOURNAL that date), when the engine was
WASM: importing `packages/kernel/dist/index.js` — the specifier `apps/desktop`
uses — loaded no MuPDF, and importing the host's entry did. Since ADR-0124 the
host's entry binds the native library at its start, and what keeps it out of
`main` is ADR-0026's barrel discipline, guarded by `proof:kernelload`: the barrel
does not reach `mupdfRaw.ts`, so importing the kernel from `main` loads no native
binding. **Invariant 25's containment covers the process the document is parsed
in**, and with a native engine invariant 20's letter — native code stays out of
`main` — now describes it exactly, where under WASM it was a proxy the product
had stepped outside of.

**Invariant 24's mechanism reads the engine the application loads.**
`proof:activecontent` scans the native library the launcher hands the
application, with its target derived from `shimPath` rather than written down,
and with both controls: no MuJS, because MuPDF's JavaScript switch is the one
export the build withholds. Until ADR-0124 the same scan read the WASM engine the
kernel's import resolved to; the answer was the same, and the principle — derive
the target the way the application does — is why it moved.

Violating that breeds two specific pathologies, both banned at the root here:
**sidecar hacks** (data smuggled through unrelated PDF fields so the writer's
model survives a round trip through a reader that cannot express it) and
**fragile identity joins** between two parsers' object numbering.

| Concern | Writer of record | Reader for view model |
|---|---|---|
| Rendering | — (presentation) | **PDF.js** |
| Text layer, text selection, search display: each line's text and box, and each letter's position (letters added 2026-10-31, [ADR-0280](DECISIONS/0280-the-text-layer-places-each-letter-where-the-engine-reads-it.md)) | — (presentation) | **MuPDF**, the kernel's structured text: the lines parsed in `main` from the host's JSON, the letters walked in the host beside it (`document.pageTextLayer`) |
| Page tree ops: delete/insert/extract/merge/split/crop/resize | **MuPDF** | MuPDF |
| A page from another open document placed onto a page as an optional-content layer (added 2026-09-14) | **MuPDF, through the object-tree writer `layers.ts` already is** — a Form XObject built from the source page with its inheritables pushed down and one graft map for the command, carrying `/OC`, drawn by an appended `q /Name Do Q`, its group appended to `/OCProperties/OCGs` and `/D/Order`. *Drawing onto pages* is `@cantoo/pdf-lib`'s, and taking it there would give `/OCProperties` a second writer ([ADR-0064](DECISIONS/0064-a-page-imported-as-a-layer-is-mupdfs-because-the-layer-is.md)). Measured 2026-09-14 on MuPDF 1.28.0 and read back by PDF.js 6.2.108: the layer is listed, draws the source's content at its place when on, and PDF.js hides it when `/D /OFF` names the group | MuPDF |
| Page reorder | **MuPDF** — inheritable attributes pushed down, then the root `/Kids` rebuilt in place, per invariant L6. **`rearrangePages` is banned** (it orphans `/AcroForm` even for an identity permutation), and so is permuting `/Kids` directly (on a nested tree that permutes subtrees and drops inherited `/Rotate`). See [ADR-0006](DECISIONS/0006-engine-capability-spike-results.md) | MuPDF |
| Annotations (all types), appearance streams | **MuPDF**, with its layout engine built in (amended 2026-10-01, [ADR-0128](DECISIONS/0128-the-shim-carries-mupdfs-layout-engine.md)): text a base-14 font cannot carry — Hebrew, Arabic and the rest — is laid out by MuPDF's HTML engine, with its bidi, shaping and Noto fallback fonts, while every HTML-family document handler stays off (ADR-0016). A document's own rich text is laid out there too, in the engine host. **A placed signature's appearance** (*Signature*, no certificate) is drawn by `signatureDrawing.ts`, the one module that draws a signature's mark for every writer, and written by MuPDF as a `/Stamp`'s (amended 2026-10-02, [ADR-0133](DECISIONS/0133-a-signatures-mark-is-drawn-once-for-both-writers.md)). A typed name is drawn as the filled outlines of one of fifteen bundled faces, which the renderer makes, and no font is written (amended 2026-10-03, [ADR-0150](DECISIONS/0150-a-typed-signature-is-written-as-outlines-of-a-bundled-face.md)). **A form field's value in a real font** is drawn over MuPDF's empty-value appearance by the text box's typesetter, in the MuPDF host, after a MuPDF redraw or a pdf-lib field command alike; MuPDF draws a `/DA` font outside its three in Helvetica, measured (amended 2026-10-11, [ADR-0229](DECISIONS/0229-a-form-field-in-a-real-font-has-an-appearance-monstera-draws.md)). **A field's border style and a tick box's check style** are drawn by Monstera too, by that step for a text field and a dropdown and by Monstera's pdf-lib provider for a button; both engines draw every style solid and one check, measured (amended 2026-10-12, [ADR-0230](DECISIONS/0230-a-fields-border-style-and-check-style-are-drawn-by-monstera.md)). **A list box's options and its chosen ones** are drawn by that step for every list box; MuPDF draws one with no options, measured (amended 2026-10-12, [ADR-0231](DECISIONS/0231-a-list-boxs-options-are-drawn-by-monstera.md)) | MuPDF |
| Form fields: fill | **MuPDF** | MuPDF |
| Form fields: delete | **MuPDF** — `deleteAnnotation` on the widget, then the empty field pruned from `/AcroForm`'s tree through the object API. Measured 2026-09-07: the engine removes the widget from `/Annots` **and** from wherever the tree references it, and leaves a field with an empty `/Kids` that every other reader still lists. MuPDF has no field-level API, so the prune is written here — which is why this is its own row rather than *create*'s inverse | MuPDF |
| Form fields: flatten | **MuPDF** — `bake(false, true)` | MuPDF |
| Form fields: create | **@cantoo/pdf-lib** — the one concern MuPDF has no API for. Text, tick box, radio, dropdown and list, and since 2026-10-10 a push button, a signature field (built from the dictionary: pdf-lib has no factory) and a date field, each with a 1 pt dark border and a white fill on a tick box and a radio ([ADR-0226](DECISIONS/0226-a-form-is-filled-under-any-picking-tool-and-designed-in-a-mode-of-its-own.md)) | MuPDF |
| Metadata, outline/bookmarks, encryption, permissions, redaction, optimize | **MuPDF**. **Optimize is MuPDF's own image rewriter, `pdf_rewrite_images`, reached NATIVELY through `monstera_mupdf.dll` and koffi in the compose host, writing a copy** (amended 2026-09-19, [ADR-0087](DECISIONS/0087-optimize-is-mupdfs-native-image-rewriter-in-the-compose-host.md)): the rewriter is not bound in the WASM build, the compose host holds no document so a native fault poisons nothing, and the open document is never changed — the sizes are compared before a destination is picked, and a result that is not smaller is not written. Measured over the corpus: −10.6%, −11.6% and −25.6% at the three settings, every page count held and 4 of 4 tagged documents keeping their structure tree, where Ghostscript dropped it from all four | MuPDF |
| Print & export rasterisation | **MuPDF**. A print is that raster of each page at the DPI the person chose, drawn by GDI (`StretchDIBits`) into the device context the operating system's print dialog (`PrintDlgExW`) answers, fitted into the printable area, from `main` — never the DOM (amended 2026-09-17, [ADR-0074](DECISIONS/0074-printing-is-mupdfs-raster-through-the-system-print-dialog-and-gdi.md)). The application's page row is where that dialog's own *Pages* starts, and the system dialog's answer is what prints; the exports to Word, PowerPoint, Excel and text take a required page set down to their writers (amended 2026-10-04, [ADR-0161](DECISIONS/0161-every-export-to-another-format-and-print-take-a-page-range.md)). Measured through *Microsoft Print to PDF*: each printed page differs from the raster sent for it by a mean 0.14 of 255, and from the other page's by 17.5 | — |
| **PDF → Word, PowerPoint and Excel** (`.docx`, `.pptx`, `.xlsx`; added 2026-09-17 ahead of D10's Office rows) | **This build's own Office Open XML parts, zipped by `fflate`.** PowerPoint and Excel are **composed in `main` a page at a time and streamed to the destination** from the substrate's MuPDF reads, so what `main` holds is ADR-0035's page bound, as the plain text export's is (corrected 2026-09-17 from *composed in the engine host*). **Word is composed in the MuPDF host** (amended 2026-10-01, the owner's list): it carries the page's pictures, which the host draws, so the package is written into the session's output directory and `main` moves it to the destination without reading it. Pictures take their place from the shared read's reading order and their pixels from a flat `preserve-images` read, drawn as MuPDF's interpreter draws them ([ADR-0072](DECISIONS/0072-office-open-xml-exports-are-written-by-this-build-over-fflate.md)). MuPDF writes none of these formats. `exceljs`, `docx` and `pptxgenjs` each reach packages that ship no licence text (all three through `jszip` → `readable-stream` → `isarray@1.0.0`), which `generateNotice.mjs` refuses, so Part A's *"use exceljs"* cannot be met alongside its notice rule; `xlsx` stays refused. Each format is written to the subset its export needs, every text value escaped by one function, and proven by opening the result in the application that owns the format | — |
| Reading and generating barcodes (added 2026-09-17 for D10's barcode row) | — (read-only; a generated barcode is written by `placeImage`, MuPDF's) | **zxing-cpp, through `zxing-wasm` 3.1.4**, loaded from its own `.wasm` bytes ([ADR-0076](DECISIONS/0076-barcodes-are-zxing-cpps-read-in-the-engine-host-written-for-the-place-image-command.md)). MuPDF's own barcode support is in its native build and not in the WASM build the kernel loads. **Reading runs in the engine host**, on MuPDF's raster of the page, because a document's pixels are input to a C++ decoder; `main` receives formats, text and boxes, bounded. **Generating runs in `main`, loaded on first use**: its input is a person's text, and the PNG it makes is the place-image command's bytes. Measured: QR, Code 128 and Data Matrix written, placed on a page, rasterised and read back exactly; a blank page reads none. The package ships only its MIT text, so zxing-cpp's Apache-2.0 and zint's BSD-3-Clause texts are rendered beside it |
| Finding a table on a page (added 2026-09-17 for D10's Excel rows) | — (read-only) | **MuPDF's `FZ_STEXT_TABLE_HUNT`, asked as MuPDF's own CSV writer asks it**: the substrate's `table` read, the shared options plus `vectors`, `accurate-bboxes` and `table-hunt`, carried by the page-text channel's closed `read` field and parsed by the one walk ([ADR-0073](DECISIONS/0073-a-table-is-the-engines-table-read-asked-as-its-own-table-writer-asks.md)). Without `vectors` a ruling line proposes no table and every generated grid came back two columns wide; with it, four of four ruled grids are exact. **An unruled table is still split at its gutters** (0 of 2), and a grid of our own over lines or word boxes is ADR-0034's refused clusterer. **A table ruled only ACROSS is read from the drawing's own rules** (amended 2026-11-19, [ADR-0297](DECISIONS/0297-a-table-ruled-only-across-is-read-from-its-drawn-rules.md)): a shaded header band and hairlines with nothing down enclose nothing for the hunt (the Supply Agreement's table, 0 tables; the report's Volunteers table, 2 without its header), so the engine host reads the page's horizontal rules, three or more of one width make the rows, and a column is a stripe no character crosses inside them; `engine/scan-tables` answers these beside a scan's pixel grids, main asks it wherever the engine saw no rule down, and one merge, `withRuledTables`, serves Excel and Word. An unruled table is still not read. The automatic engine reads the page's text as it is. **A scanned table is read by a service that answers tables** ([ADR-0086](DECISIONS/0086-a-scanned-table-is-read-by-a-service-that-answers-tables.md), amended 2026-09-19): **Azure's Layout model** (`prebuilt-layout`) and **Claude asked for the table as structured output**, each reporting cells with their row, column and spans, in `main` and through the one client each service already has. **A page past Claude's image limits at 72 dpi is read in full-width bands**, its rows carrying their place, and a table continuing across a band is joined ([ADR-0255](DECISIONS/0255-a-region-too-large-for-claude-is-read-in-tiles-and-joined.md)). **Tesseract is not a table engine**: it answers words and lines, so its only table would be the grid over word boxes ADR-0034 refuses |
| **Page image → WebP encoding** (added 2026-09-16 ahead of D10's WebP half) | **`@jsquash/webp`'s libwebp encoder, WASM, executing inside the engine host over the pixmap the row above produced** ([ADR-0070](DECISIONS/0070-a-page-image-is-encoded-as-webp-by-libwebps-wasm-in-the-engine-host.md)). MuPDF 1.28.0 and Electron's `nativeImage` encode no WebP, so the concern had no writer. The rasteriser is not duplicated; this row only turns MuPDF's pixels into bytes. It runs in the host for OCR recognition's reason — its input is a bitmap we produced, so containment is unchanged and the page's RGBA stays off the pipe. The package's own `.wasm` bytes are handed to its `init` as Emscripten's `wasmBinary`, because the package's default loader fetches by URL and fails under Node (measured 2026-09-16); which build, SIMD or not, is `wasm-feature-detect`'s answer, the detector the package calls. `sharp` stays a development dependency | — |
| **OCR recognition: a raster becomes characters and their boxes** (added 2026-09-10 ahead of Stage 6's rows) | **`tesseract.js-core`, driven directly, executing inside the engine host.** The matrix had a row for the OCR text **layer** — the embedding, `@cantoo/pdf-lib` — and none for the recognition, so D6's rows 2 to 7 all sat on a concern with no writer. `BUILD-PROMPT.md`:473 names `tesseract.js`; :806 puts only the TrOCR/onnxruntime stack in the download-on-demand class, so this one ships. **THE BINDING IS THE CORE AND NOT THE WRAPPER, 2026-09-10** ([ADR-0050](DECISIONS/0050-the-ocr-binding-is-tesseracts-core-driven-directly.md)): `tesseract.js@7.0.0` reaches `tr46@0.0.3`, which ships no licence file while declaring MIT, so `generateNotice.mjs` refuses it — correctly, and that refusal is not waivable by an ADR. `tesseract.js-core@7.0.0` is the package the WASM is in, declares **no dependencies**, ships an Apache-2.0 LICENSE, and is the version the wrapper itself pins. Measured against the same page the wrapper was probed with (`scripts/research/ocrCore.mjs`): **2,016 non-whitespace characters, 41 lines, 402 words all carrying a box, mean confidence 94** — identical, in 3.8–4.4 s against 4.8–5.2 s. The wrapper's worker orchestration is what this build does not want, since recognition already runs in a contained process; its model CDN is what ADR-0014 constraint 1 rules against; and `api.GetJSONText()` is the core's own renderer for the word tree. **[ADR-0014](DECISIONS/0014-ocr-stays-inside-the-engine.md)'s second ground is measured false for the engine this application loads** (`scripts/research/ocrSurface.mjs`, 2026-09-10): `tesseract`, `leptonica` and `ocr_` occur **0** times in the WASM binary the kernel's own `mupdf` import resolves to and **0** times across its four declaration and wrapper files, against **2, 4 and 9** in `monstera_mupdf.dll` — the artefact nothing under `packages/` loads. Each count carries its own anchor: libmupdf's error text is present in both binaries, and `PDFDocument`/`StructuredText` in the two surface files that declare the API, so a zero is an absence rather than a blind scan. **WHERE it runs is decided here rather than at a call site.** Recognition consumes a bitmap **we produced**, so the document-parse boundary invariant 25 governs was already crossed by the rasteriser — and that rasteriser is MuPDF's, in the host, by the row above. Running recognition beside it means no eight-megabyte bitmap crosses a pipe per page, no second rasteriser exists for OCR input (B3a), and containment is unchanged: tesseract.js parses no document bytes. Its language and data directory are **ours** and are never influenced by a document (ADR-0014 constraint 1). **AMENDED 2026-09-11 — THE ENGINE IS NAMED BY THE REQUEST** ([ADR-0052](DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md)), because a second engine is a second answer to this row's own question and two writers for one concern is B3 unless the choice lives in exactly one place. `OcrRequest` carries the engine, the implementations sit behind one module boundary, and each answers a `RecognisedPage` — so nothing downstream chooses, and another engine adds a member rather than a surface. **THE LOCAL HANDWRITING ENGINE THIS WAS WRITTEN FOR IS REMOVED, 2026-09-18** ([ADR-0085](DECISIONS/0085-handwriting-is-read-by-a-service-and-the-local-engine-is-removed.md), the owner's decision): TrOCR's models are fine-tuned on the IAM Handwriting Database, whose terms are non-commercial research only, and the small model publishes no licence. So **Tesseract is the one local engine**, its runtime, models and ONNX Runtime files are gone, and handwriting is read by the network engines below, **on a region** as before. **AMENDED AGAIN 2026-09-12 — WHERE an engine runs is per engine, decided by what its input must reach** (ADR-0052's addition). *Both execute in the host* was true and about the two **local** engines; D6 row 8's Azure Document Intelligence is an HTTPS call, and invariant 25 gives the host no network — the same sentence that keeps every download in main. So `azure` executes in **`main`**, and what that gives up is precisely what the clause above protects: the raster crosses. Unavoidable and cheap in those terms, because the bytes are leaving the machine regardless and a pipe hop is nothing beside the upload. **No second rasteriser and no new channel**: `engine/snapshotRegion` already writes a region's PNG into the granted output directory, and it gains **the matrix mapping that PNG's pixels back to PDF user space** — six numbers — so the page transform, the crop origin and the `/Rotate` stay in the one process that holds them rather than being reconstructed main-side, which is FFFFFF-1 arriving in a third engine. Sending a rasterised region also keeps the service's answer in `pixel` rather than `inch`, so a third engine adds no fourth frame. **AMENDED 2026-09-13 — THE NETWORK ENGINES ARE A DECLARED SET, AND MAIN HOLDS ONE RECOGNISER PER ENGINE** ([ADR-0057](DECISIONS/0057-a-network-recogniser-is-keyed-by-engine-and-a-providers-key-is-the-providers.md)). A second network engine (Claude, D6) arrived where *runs in main* was three literals, one of them a ternary that would have recognised any new engine as handwriting. `NETWORK_OCR_ENGINES` in the contract is the only list; main's recognisers sit in a record keyed by it, so an engine without one does not compile; each takes the host's raster and frame. Claude's raster is sized so it is never resized server-side, its answer is schema-constrained and re-validated, and every stop reason but `end_turn` is refused by name. Its key is the provider's — one secret Stage 9's registry takes | — |
| In-place text editing (line/run rewriting), styled runs, HD render | **MuPDF** writes the words — the operator writer, `editTextOperators`, for every page since [ADR-0266](DECISIONS/0266-edit-text-writes-only-the-edited-blocks-own-instructions.md) (PDFium writes no Edit text change; corrected 2026-10-25, the stage audit's AUD-1). Styled runs and HD render are reads. | PDFium. **The GAP, recorded 2026-09-09 ([ADR-0049](DECISIONS/0049-the-editor-groups-its-own-engines-runs-and-a-person-confirms-the-grouping.md)): PDFium does not group runs into visual lines.** `FPDFText_CountRects` answers one rect per run — measured at 4 for four runs whether the two sharing a baseline are 170pt or 3pt apart (`scripts/research/pdfiumLines.mjs`) — so there is no engine answer for the substrate to own options over, which is the route [ADR-0034](DECISIONS/0034-the-text-substrate-owns-the-engines-options-not-its-own-clusterer.md) takes for the reading side. What PDFium **does** answer is `FPDFText_GetTextObject`, which maps a character to its page object (40 of 45 in that run; the other five are its own *generated* spaces, flagged by `FPDFText_IsGenerated`) — so a range of text converts to editable objects inside one engine's frame. The editor therefore owns a grouping, by vertical **overlap** and with no tunable constant, and a person confirms it before anything is written. **Since 2026-09-23 that grouping forms BLOCKS and a person edits them in place on the page** ([ADR-0096](DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md)); a block that grows reflows into new objects made in the page's own fonts — `FPDFPageObj_CreateTextObj` round-trips 426 of 457 corpus runs, and a font that cannot carry what was typed is detected on the live text page (`scripts/research/pdfiumReflow.mjs`). **Since 2026-10-05 a word the run's font cannot carry goes whole to the first face of one resolver that carries it, and
only a word no face carries whole is split, grapheme by grapheme; in an edit the word is its own text object in that
face, with the space before it, the rest of the run in its own font, and no ToUnicode is written after the save: PDFium
builds its own from the loaded subset's cmap, a character past the BMP is set by glyph id, and a box font's cmap maps the
real character to the box** ([ADR-0173](DECISIONS/0173-an-edits-word-its-font-cannot-carry-is-its-own-piece-in-the-resolvers-face.md);
[ADR-0172](DECISIONS/0172-one-font-resolver-open-fonts-bundled-by-fingerprint-subsets-made-in-the-host.md), superseding [ADR-0097](DECISIONS/0097-a-page-is-translated-as-one-block-edit-and-a-font-that-cannot-carry-it-falls-back.md)'s twin in a standard font, which carried WinAnsi alone: 308 of 325 runs, `中` for 0, `scripts/research/pdfiumFallbackFont.mjs`): a sibling font in the document, an installed font whose `fsType` allows editing, a bundled open face, each loaded by `FPDFText_LoadFont` as a HarfBuzz subset with a unique `TAG+Name`, because PDFium writes fonts of one name as one page resource (measured); a character no face carries is the `□` glyph mapped to that character, and the read-back still reads every write. One `editTextBlock` carries a page's blocks, which is how a translated page is one edit; a one-line block wraps at its column rather than at its own old end, and a translated block is FITTED — shrunk uniformly, never below 0.6, until it ends above its original bottom. **Since 2026-10-26 the editor shows each word in the face that will draw it on the page** ([ADR-0271](DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md) section 3, the owner's font rule): a word the edit leaves as it was in the face PDF.js already loaded for its run's font, where PDF.js loaded one, and otherwise in the face the writer would set it in; a new or changed word in the face the writer will write, the chain's answer, which one bounded read answers when the block opens (`document.blockFaces`, cached per block and version, never asked while typing). PDF.js 6.2.108 was measured loading a face that draws the run's own text for embedded TrueType, Type 1, CFF and WinAnsi subsets, and none for a Type 3 font or a standard font the page does not embed. A run is matched to PDF.js's font by where its words stand on the page, never by name, since two subsets may share one. No font is built from glyph drawings anywhere, and no font program crosses to the renderer for the editor. From 2026-10-06 the editor drew a run in a font the PDFium host rebuilt from its embedded sfnt program ([ADR-0175](DECISIONS/0175-the-typing-box-draws-a-run-in-its-own-font-rebuilt-in-the-host.md)), and from 2026-10-14 one the host wrote from PDFium's glyph paths ([ADR-0238](DECISIONS/0238-a-run-whose-program-is-not-an-sfnt-is-drawn-in-a-font-built-from-its-drawn-glyphs.md)), both crossing as bytes on `document.runFonts`; both are retired. **Since 2026-10-19 a Type 3 run's kind, weight and name are its descriptor's** ([ADR-0256](DECISIONS/0256-a-type-3-runs-face-is-read-from-its-descriptor-by-mupdf.md)): PDFium reads such a run as no font, so on a page the operator writer edits `main` asks MuPDF (`engine/text-faces`) for each font's descriptor face and weight and which of PDFium's objects shows in it, and fills only the runs PDFium left unnamed. **Since 2026-10-24 every Edit text change is written by MuPDF's operator writer, which changes only the edited block's own instructions** ([ADR-0266](DECISIONS/0266-edit-text-writes-only-the-edited-blocks-own-instructions.md)): PDFium's page rewrite writes every object of the page again, and names a font's resource by its base name, so on a page showing two subsets of one name every untouched character of the second was re-fonted (the owner's brochure, 231 of 464 edits refused); PDFium writes no Edit text change, since on a page whose text is packed inside a form its rewrite moved text and pixels elsewhere on every edit and its read-back saved them (corrected 2026-10-24), and **since the same day text inside a form XObject is edited in the form's own content** ([ADR-0269](DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md)): each placement of a form showing text is read by PDFium as a page MuPDF builds in memory (the page's boxes, the form's resources, the form's stream under the CTM at its `Do`), its blocks offered among the page's own carrying their placement, and an edit of one is the operator writer's on that form's stream alone, a form used elsewhere first copied for this placement — read in the state the form inherits at its `Do`, its blocks growing within their form, its `/BBox` grown to hold what is typed (ADR-0269's corrections of 2026-10-25); no note and no *Unpack it*; a line a wrap pushes down is carried as its own operators, only its position changing; the operator writer's MuPDF reading checks each line whose words the edit set, each on its own, a U+FFFD standing for any one character. **Since the same day no read-back refuses an Edit text change** ([ADR-0270](DECISIONS/0270-edit-text-writes-what-the-person-typed-and-never-refuses-it.md), the owner's rule *write what the person typed*): the edit is kept, and a difference either read-back finds is a writer defect logged to the diagnostics log, never shown; the one guarantee, every byte outside the edited block's own instructions unchanged and pushed lines moved by position alone, is checked on every write and proven 0 over the corpus; a word is always set in some face, GNU Unifont the last of them (it draws the Basic Multilingual Plane; a CFF face is embedded as a program built in code order) and the box only past that plane (ADR-0270's corrections of 2026-10-24 and 2026-10-25). **Find & replace and spelling replacements take the same writer** ([ADR-0267](DECISIONS/0267-find-replace-and-spelling-write-through-the-block-writer.md)): a Replace all is one `editTextOperators` per page and stream — the page's own content and each form's (ADR-0269) — where the search finds the query, its blocks' words spliced by `replaceMatches` with the find bar's own matcher, the pages one undo step (ADR-0200); a spelling replacement of one word is one block's edit at the word's point. Before that date, **a page whose own content shows Type 3 text was written by MuPDF, not PDFium** ([ADR-0176](DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md)): PDFium's regeneration drops every Type 3 text object of a page it touches, so such a page is written by `editTextOperators`, routed to MuPDF with the same block wire and its PDFium pre-read reaching the host by `engine/apply-file`, undone by checkpoint, which the owner decided on 2026-10-06 is the undo for this command: the whole-document copy loses nothing an inverse would restore, and Decision 7's content-and-fonts prior is not built (ADR-0176, corrected 2026-10-06). It changes only what the edit reaches: a paragraph reflows from its first changed line and stops where it comes back into step (ADR-0179 Decision 4, which replaced the line-by-line rule this sentence stated); within a line it rewrites, from its first changed run to its end, the operators show nothing at the same advance and the new words are one `q BT … ET Q` before the run's text object — or after it, where that object holds the line's kept words before the edit and none after, so the page reads in order — and a word no one page font carries is set across the page's fonts in the longest stretches each carries, a word yielding no pieces always reporting its characters (ADR-0176's corrections of 2026-10-19); PDFium's numbering is reproduced from the bytes (the k-th showing operator that shows a code, measured) and checked against PDFium's reading on every edit. `document.textBlocks` names each page's writer, `rewrite: 'objects' | 'operators'`, read by MuPDF (`engine/page-rewrite`), and the editor sends the command it names. **A word such a page cannot draw goes to the resolver's face or the box** ([ADR-0177](DECISIONS/0177-a-word-a-type-3-page-cannot-draw-is-set-in-the-resolvers-face-or-the-box-by-the-mupdf-host.md)): the MuPDF host is handed the font folders the PDFium host is, the order is ADR-0176 Decision 5's planned by `editPieces.ts`, a face and the box are embedded by `cidFont.ts`, the one CID-font writer, as fresh page resources, and the apply answers its boxes; built 2026-10-06, the shaper loaded on the first edit that needs a face. Owed as of 2026-10-06: page translation, which still sends `editTextBlock` and so refuses on such a page with nothing changed. **Since 2026-10-06 the unit of an edit is the paragraph** ([ADR-0179](DECISIONS/0179-a-paragraph-is-the-editors-unit-and-a-reflow-keeps-each-word-in-its-own-style.md)): a block's `text` is its paragraphs, a hard break a line break and a soft wrap one space, with `softLines` on the wire saying where the read found soft wraps (one function, `softEnds`, decides); every character of the new text belongs to the run that wrote it, so a reflowed word keeps its style; a paragraph reflows from its first changed line and stops where a new break lands on an old one; and its alignment, first-line indent and paragraph spacing are read from its lines by relations, with justified text written left-aligned, stated. **Since 2026-10-06 an edit may also say how its words are set, and a block has commands of its own** ([ADR-0180](DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md)): a block entry may carry `marks` (what a span of the person's words IS: bold, italic, underline, size, colour, family, rise) and `paragraphs` (alignment, indents, spacing), both optional and absent meaning *as the read found it*; a list is a prefix and a hanging indent; both writers apply marks as pieces; `places` moves, resizes (a new measure) and rotates a block as one thing, and `inserts` adds a box, both on the same block wire and so one layout and one undo step (the ADR's correction of 2026-10-06 replaces the two commands it first named). **From 2026-10-12 to 2026-10-24 text packed inside a form was edited directly** ([ADR-0232](DECISIONS/0232-packed-text-is-unpacked-by-the-edit-that-changes-it.md)): where a page's `objects` read found characters no object holds, main read it again with `unpack`, which promotes the host's in-memory copy and saves nothing, and an edit sent from that read carried `unpack` and promoted the page in the same command before it wrote. **No page is read so since ADR-0266's correction**, because only a PDFium-written page was, and that writer was measured disturbing every such edit; the mechanism stays in place, unreached, for the MuPDF inlining that is to replace it. **Since 2026-10-26 a block that grows overlaps what is below it, and nothing else on the page moves** ([ADR-0271](DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md) section 11.1, the owner's decision, retiring [ADR-0249](DECISIONS/0249-a-paragraph-that-grows-pushes-the-text-below-it-down.md)): the read names no column below a block and no room, an edit carries no pushed block, no writer moves one, no markup is moved with one, and nothing moves up when a block shrinks. The open editor's outline shows the block's new extent, so the person sees the overlap. From 2026-10-16 to 2026-10-26 a block that grew pushed the text below it in its column down by what it grew, within the room to the footer, with its markup moved in the same undo step (ADR-0249). **Since 2026-10-16 the font picker draws each family in itself** ([ADR-0250](DECISIONS/0250-the-font-picker-draws-each-family-in-itself.md)): an installed family by `local()` under its face's full name, a bundled one from bytes on `fonts.bundledFace` (a sanctioned byte crossing; its family is a closed enum, answered by `main` from a table keyed by it), and a name neither can draw in the interface font, marked |
| Content composition: new document generation (markdown/CSV/TOC/image-to-PDF), drawing onto pages (OCR text layer; watermark, headers/footers and Bates since 2026-10-13 are the MuPDF writer's, set in the text boxes' faces, [ADR-0235](DECISIONS/0235-stamps-are-drawn-by-the-mupdf-writer-in-the-text-boxes-faces.md)) | **@cantoo/pdf-lib** — pdf-lib itself is unmaintained since 2021-11-06. **Drawing onto an open document's pages executes in the engine host, beside the session it came from, never in `main`** ([ADR-0121](DECISIONS/0121-main-never-holds-two-images.md), 2026-09-29): it parses the whole document, and §9.17's `main` *"never parses"* — measured, it took `main` to 4–5× the file. **A new document composed from a file a person picks to import executes inside the compose host, never in `main`** ([ADR-0060](DECISIONS/0060-an-imported-source-is-parsed-in-a-contained-host-that-holds-no-document.md), 2026-09-13): the source is input someone else chose, and threat model §2 puts document parsing of any kind outside `main`. The Markdown parse is `markdown-it`'s, measured bounded on eight hostile inputs where `marked` aborted Node and `micromark` ran past 90 s. **A composed document's text is set in the faces one resolver chooses, word by word** ([ADR-0172](DECISIONS/0172-one-font-resolver-open-fonts-bundled-by-fingerprint-subsets-made-in-the-host.md), 2026-10-05), embedded as HarfBuzz subsets made in the compose host, one CID per glyph and its characters so pdf.js copies what was written; right to left text is ordered by `bidi-js` and shaped by HarfBuzz; a character no face carries is a `□` mapped to that character, and no character refuses an import | — |
| Digital signatures (PKCS#7) | **`@signpdf/signpdf` + `@signpdf/signer-p12`, over a placeholder THIS BUILD writes** — executed 2026-09-12 against a real document, which is the gate ADR-0006 left for Stage 7 ([ADR-0054](DECISIONS/0054-the-signing-core-ships-and-the-placeholder-is-ours.md)). The signing core is **4 packages**, each carrying its licence; `@signpdf/placeholder-plain` would take it to **125**, seven of them shipping no licence text and one a deprecated `crypto-js`, which is ADR-0050's refusal at seventeen times the scale — so the placeholder is `@cantoo/pdf-lib`'s, as the form rows' dictionaries already are. The contract is a literal token shape, `/ByteRange [0 /********** /********** /**********]` with slots 1-3 as PDF **names**, written with `useObjectStreams: false` so the signer can find the `/Contents` hole in the raw bytes. Measured: the signed file is the **same length** as the placeholder, the signature verifies against the certificate, and the `messageDigest` attribute matches SHA-256 of exactly the covered ranges. **A timestamp is an unsigned `id-aa-timeStampToken` on the signature, requested through a port the composition supplies from a declared authority list, and verified before it is embedded** ([ADR-0058](DECISIONS/0058-a-timestamp-authority-is-verified-not-trusted-and-its-request-may-be-plain-http.md)). **The placeholder, the appearance and the picture's decode, and `@signpdf`'s placeholder scan, execute in the MuPDF host beside the session; `main` keeps the key, checks the four byte-range numbers against the hole without scanning, and signs** ([ADR-0148](DECISIONS/0148-signings-parse-runs-in-the-mupdf-host-and-main-keeps-only-the-key.md), 2026-10-03): the command crosses without the certificate or the passphrase. **`main` signs a digest, in place** ([ADR-0248](DECISIONS/0248-a-signature-is-made-over-a-digest-read-from-the-prepared-file.md), 2026-10-15): the prepared file is copied into `main`'s own storage, the hole read alone, the bytes outside it hashed a part at a time, and the PKCS#7 built around that digest from node-forge's pieces (`signedDigest.ts`), held byte-identical to `signer-p12`'s `P12Signer`, which stays as the oracle and no longer signs | node-forge parses the PKCS#12 and the DER and **signs**; a foreign signature is verified with Node's `crypto.verify` (`signedDataCheck.ts`), so verifying one needs no `@signpdf` at all. A visible signature's look is drawn by `signatureDrawing.ts`, the module MuPDF's placed signature takes too (amended 2026-10-02, [ADR-0133](DECISIONS/0133-a-signatures-mark-is-drawn-once-for-both-writers.md)) |
| Text extraction, plain and layout-preserving | — (read-only) | **Plain: MuPDF** structured text, through the one substrate (`plainTextOf`), streamed to disk a page at a time so `main` holds at most the largest page ([ADR-0035](DECISIONS/0035-extracted-text-is-never-resident-in-main.md)). **Layout: Poppler's `pdftotext -layout`, 26.09.0, run as a separate CONTAINED process and never linked** (amended 2026-09-16, the owner's choice; [ADR-0071](DECISIONS/0071-layout-preserving-text-is-popplers-pdftotext-in-a-contained-process.md)). ENGINE-SPIKE H7's layout part (2026-09-14) found MuPDF's lines right on every fixture and **no layout output** under any option the engine names, and a row grid over those lines is the clustering ADR-0034 keeps out of the kernel — it failed a `/Rotate 90` page. So the layout is Poppler's own, through the external-converter seam: the contained launcher's `converter` kind, an AppContainer and a one-process job granted only the input's snapshot directory and the output directory, measured running there with both controls (an ungranted stage writes nothing; a path outside the pair is refused). The build is conda-forge's `poppler-26.09.0-h924501e_0`, provisioned as the twenty-two files `pdftotext.exe` loads, each package pinned by SHA-256, with every licence text and an offer of source in the notice; no component is GPL-2.0-only (FreeType is taken under the FTL). This is not the founding record's "when Poppler available", which stays withdrawn: that was a feature conditional on a binary being present, and this is a pinned writer **The COLUMNS half is executed** (2026-09-02, MuPDF 1.28.0): lines never merge across a gutter at 268pt or 60pt, and `FZ_STEXT_SEGMENT` yields column-major reading order — so no second engine and no clusterer of ours ([ADR-0034](DECISIONS/0034-the-text-substrate-owns-the-engines-options-not-its-own-clusterer.md)). **THE TABLES HALF IS EXECUTED, 2026-09-10** — it read *stay unexecuted* while no fixture contained a table, and the corpus now carries table-bearing documents. `FZ_STEXT_TABLE_HUNT` scored on against off over the eleven-document corpus: **two of the six documents carrying text change, at −1.5 and −17.5 points of line agreement against PDFium, and none improves**, with a constructed grid as the control that separates *found no table* from *the option never reached the engine*. It stays **off** for this row and stays a per-consumer opt-in — see §3.2, where that reading is corrected: it asked without `vectors`, which MuPDF's own table writer sets, and the *Finding a table* row takes the engine's table read as that writer asks it ([ADR-0073](DECISIONS/0073-a-table-is-the-engines-table-read-asked-as-its-own-table-writer-asks.md)), and note there why a fall in line agreement is not on its own the argument ([ADR-0013](DECISIONS/0013-pdfa-export-and-text-extraction-engines.md), corrected 2026-09-10) |
| **Tagged-PDF structure: the reading-order inspection's read** (added 2026-09-14 ahead of D8's row; the accessibility check will read the same structure) | — (read-only) | **MuPDF** structured text with its own `structured` option, a per-consumer opt-in named in the one substrate module and never part of the shared option set ([ADR-0065](DECISIONS/0065-a-tagged-documents-structure-is-the-engines-read-on-its-own-request.md)). MuPDF's type surface declares no structure-tree API, and a `/StructTreeRoot` walker here would be a second opinion about the standard. Measured that day on MuPDF 1.28.0: the option returns the tag roles nested and in structure-TREE order, while the product options alone give segmentation's `Div` blocks in stream order; on the owner's corpus 4 of 11 documents are tagged, and on 5 of their 8 pages carrying text the two orders differ, so the shared set must not take it. Read one page at a time on `engine/page-text` through a closed request field, parsed by the one reader; the largest tagged page read is 0.397% of that channel's bound |
| Office document → PDF (import: `.docx`, `.xlsx`, `.pptx`) | **ONLYOFFICE's `x2t`, through the external-converter seam, contained, never in `main`** ([ADR-0120](DECISIONS/0120-office-import-is-onlyoffices-x2t-contained.md), 2026-09-29, ending [ADR-0092](DECISIONS/0092-office-import-is-deferred-because-libreoffices-pipe-cannot-be-contained.md)'s deferral by its third route). MuPDF, PDFium and `@cantoo/pdf-lib` read none of these formats, and threat model §2 keeps document parsing of any kind out of `main`. Measured: `x2t` converts all three inside the AppContainer with only its tree and a session pair, where LibreOffice's fixed-name pipe could not be created. Provisioned from Document Builder v9.4.0's pinned archive, pinned file by file; fonts are ONLYOFFICE's bundled set and, since 2026-10-05, the bundled open faces of [ADR-0172](DECISIONS/0172-one-font-resolver-open-fonts-bundled-by-fingerprint-subsets-made-in-the-host.md), with a cache generated from those alone; which face `x2t` picks stays ONLYOFFICE's rule. The PDF it writes opens by the one open route. ADR-0063's seam and its Decision 2 stand | — |
| PDF/A-2b export (Stage 8) | **Ghostscript's `pdfwrite`, 10.08.0, through the external-converter seam, contained** — MuPDF has no PDF/A output mode and veraPDF validates without converting ([ADR-0013](DECISIONS/0013-pdfa-export-and-text-extraction-engines.md); built 2026-09-17, [ADR-0075](DECISIONS/0075-pdfa-2b-is-ghostscripts-pdfwrite-and-what-it-removes-is-reported.md)). Fixed arguments, compatibility policy 1, and the output intent passed inline from the sRGB profile in Ghostscript's own ROM — without it veraPDF fails the output on two rules, with it the generated H6 fixture and **11 of 11 corpus documents pass PDF/A-2b** (veraPDF 1.30.2, 2026-09-17, uncontained). **Ghostscript's exit code is not the report**: all three policies exited 0 on a document whose annotation it could not carry, and policy 2 printed *aborting conversion* while writing a passing file. **Since 2026-10-13 (the owner's N7, ADR-0075's correction) its words are never shown**: the level is chosen (PDF/A-2b by default, 1b or 3b); a copy is first prepared in the compose host, where each annotation is given what PDF/A requires and what cannot be kept is removed there and named by kind and page; a removal line Ghostscript still prints is counted, never quoted; and the output's own declarations (its XMP `pdfaid` part and conformance, an output intent) are checked as it is written, or no file is kept. The build is conda-forge's `ghostscript-10.08.0-hac47afa_0`, five files, with each statically linked component's licence in the notice; none is GPL-2.0-only. veraPDF and its Java runtime validate in development only and never ship | — |

### 3.1 The matrix is evidence, and stays that way

**This table was provisional and is no longer.** Every row above was executed
against a real document before the kernel was built on it, and the results are
in [ADR-0006](DECISIONS/0006-engine-capability-spike-results.md) and
`docs/ENGINE-SPIKE.md`.

That mattered: **two of the founding matrix's three stated justifications were
false**, and the most consequential finding was one no type declaration could
have revealed — MuPDF's `rearrangePages` reorders pages correctly while
silently dropping `/AcroForm`, even when passed the identity permutation.
Reading the API surface would have produced confidently wrong architecture.

`scripts/spike/engineSpike.mjs` is kept and runs in CI as a **regression gate**.
Each case records the verdict this table depends on, and the script fails when
reality differs — so an engine upgrade that changes any of these behaviours
turns the build red rather than quietly invalidating the matrix underneath it.

Adding a row still means executing it first.

### 3.2 Standing rules

- **PDF.js is never a source of truth.** It renders. The renderer's annotation
  and form models come from the kernel via the view model.

  **A field is filled where it is on its page** (amended 2026-10-05,
  [ADR-0168](DECISIONS/0168-a-field-is-filled-where-it-is-on-its-page.md)), by
  the application's own form layer over the field's rectangle from
  `document.formFields`, never by PDF.js's form layer, whose
  `annotationStorage` would hold values the document does not. What may be
  filled, and how, is one function the page and the Forms panel both take; at
  rest the page shows the document's own appearance. **A press on a field fills
  it under any tool that picks rather than draws** (amended 2026-10-10,
  [ADR-0226](DECISIONS/0226-a-form-is-filled-under-any-picking-tool-and-designed-in-a-mode-of-its-own.md)):
  the comment Select tool declares `fillsFields`, the form layer then sits above
  its surface with every comment subtracted from each field's press area, and the
  Hand tool fills where a press starts on a field. Designing fields is a mode of
  its own, *Edit fields*, in the one tool slot.
- Engine handles are cached in `DocumentService`, created lazily, and **all
  invalidated together** on any mutation. One parse per engine per version,
  maximum.
- If MuPDF's JS API genuinely lacks a needed write, document the gap — which API
  was checked, what is missing — and pdf-lib may take that concern, recorded as
  an ADR so the matrix stays truthful. **The matrix is law; silent second
  writers are defects.**
- Adding an engine requires an ADR: the gap, the engines checked, the licence
  and its AGPL interaction, the process it runs in. A fifth engine is not
  forbidden; an undeclared one is.
- **Unlocking an encrypted document is an OPEN, and `needsPassword` is banned**
  ([ADR-0055](DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md),
  added 2026-09-12 ahead of Stage 7's row). Measured that date: MuPDF's
  `needsPassword()` is `pdf_needs_password`, which calls
  `pdf_authenticate_password(doc, "")` — so **it is an authentication attempt,
  and a failed attempt destroys the file key a successful one derived.** One
  call after a correct password takes a page from 24 structured-text blocks to
  zero and rasters it blank, with the engine printing *incorrect header check*
  as it inflates streams nothing decrypted. The protocol is therefore **one
  password attempt per `openDocument`**: the host never holds a locked session
  between attempts, so *a session that was authenticated against and lost* is
  not a state the wire can produce. `monstera/no-needs-password` is the rule;
  the ban is on the member name, because the danger is that the call reads as
  the right one.

  **The password crosses into the engine host**, on `engine/open`, and that is
  the one thing here that looks like a containment decision and is not: a host
  that opens an unlocked document holds the plaintext, and a host given a
  password holds the same plaintext one call later. The containment is for the
  **parse**, which is unchanged.

  **Main holds it while the document is open, and nowhere else keeps it**
  ([ADR-0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md),
  2026-10-05, the owner's answer, superseding ADR-0055's *main does not keep
  it*). One holder per document, `DocumentPasswords`, holds the password that
  opens the document as it stands, as a `HeldPassword` that no serialisation
  can write, wiped at close. It is handed to the MuPDF host on every open of a
  session, so `recycle`, a renewal and a rebuild reopen a document opened
  locked, and to the PDFium host with every image it opens. It crosses to a
  host in the frame and never in a file the transport writes: a file-routed
  call's credential-named values are lifted into the frame beside the file's
  name, in both directions (ADR-0171's correction of 2026-10-05). It is never
  written to disk, a log or the undo log (a protect's log entry keeps no password; a
  side table keyed by the entry holds it for redo), and main never sends it to
  the renderer. Every working copy of a document opened locked is the
  document's own encrypted form. **The renderer keeps what the person typed**
  for its own view of that document, in memory, wiped at close (Decision 7).
  **A protect leaves no *silently* unprotected copy** (Decision 8, amended by
  [ADR-0178](DECISIONS/0178-a-protect-that-applied-is-not-failed-by-a-copy-it-could-not-seal.md)):
  it is invertible, so its
  undo takes no checkpoint, except on a document carrying its own encryption,
  whose checkpoint is encrypted as the file is; it refreshes the canonical image; and before it
  answers, every plaintext copy it can write is encrypted under its terms. A copy
  it **cannot** write at that moment — one another program holds — does not fail
  the protect, which has already applied: `document.execute` answers the copies
  left unsealed by name and the person is told, so the residual is visible and
  finished by protecting again, never a lie that the protect failed nor a silent
  linger (ADR-0178, found by R14). Main holds the
  standing protection and every key until close, and every reopen of a copy is
  told the standing, so an older copy comes back as the document it was.
- **A grouping of our own is permitted where no engine answers, and only where a
  person confirms it** ([ADR-0049](DECISIONS/0049-the-editor-groups-its-own-engines-runs-and-a-person-confirms-the-grouping.md)).
  ADR-0034 forbids a second clusterer and leaves one test — *does it read a
  coordinate to decide grouping* — which the editor's line grouping fails. What
  makes it legal is not the reading but **where its output goes**: an extraction
  path's grouping becomes text somebody takes as the document's content, feeding
  search, export and the text layer, and a wrong answer there is silent. The
  editor's reaches **the in-place editor and nothing else**
  ([ADR-0096](DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md),
  which moved it off a dialog on 2026-09-23): each block is outlined around the
  very words it would replace, and nothing is written until a person types into it.

  So the rule stays checkable rather than becoming a judgement: **does this
  grouping's output reach any consumer other than the in-place editor a person
  answers, or a translation written back into the very blocks it was read
  from?** The second clause arrived 2026-09-24
  ([ADR-0097](DECISIONS/0097-a-page-is-translated-as-one-block-edit-and-a-font-that-cannot-carry-it-falls-back.md))
  and keeps what licensed the first: the output never becomes text taken as the
  document's content, and what the grouping decided is written where it was read,
  on the page, where undo reverses it. Any other caller is the moment it has
  become an extraction path, and ADR-0049 stops covering it. Its extent leaves the
  kernel to place that editor and decides nothing in the renderer.

  **One join is the PDFium host's, and only one**
  ([ADR-0130](DECISIONS/0130-a-documents-size-never-refuses-an-action.md), 2026-10-01, and its correction): text
  objects next among the page's runs, in one style, abutting on one line (their heights overlapping) are one run, named by the first object and carrying the last, and the
  same function expands a named run when an edit applies — one join in one module, read and apply alike. A page
  drawn one glyph per object no longer outgrows the text read. Lines and blocks stay `main`'s, under the rule above.
- **A list that grows with the document crosses in parts, and a count bound on a document's content is a
  hostile-host bound, derived** ([ADR-0130](DECISIONS/0130-a-documents-size-never-refuses-an-action.md)). A
  person is never told an action cannot be done because of their document. A document-wide list is asked for
  from an offset and answered a part at a time, each part bounded — invariant 11 is *per operation* — and the
  bound a host answer keeps is `ENGINE_ANSWER_FILE_MAX_BYTES` over the smallest item it can carry, which no real
  document reaches; a cap a real document can reach is a defect owed a part or a join.

  This licenses no tolerance constant. The groupings this permits are relations
  with no number to tune — vertical **overlap** for a line, and for a block, gaps
  compared against the line's **own height** — so Part E2's *"constants change
  only with a corpus score"* survives with nothing here to govern, exactly as
  ADR-0034 left it for the reading side.
- **A PDFium rewrite is saved only when it reads back as edited**
  ([ADR-0169](DECISIONS/0169-a-pdfium-rewrite-is-saved-only-when-it-reads-back-as-edited.md)).
  `FPDFPage_GenerateContent` writes a Type 3 text object with no font and no
  text, so any rewrite of a page that carries one erased it and answered success
  (measured: 60 text objects to 1 on a Chromium print). Every page a PDFium
  session regenerates records its text objects as edited, each with what it says,
  its font and whether the edit wrote it, and `serialise` reopens what it saved
  and answers the bytes only when every such page reads back the same: the count
  first, then every object the edit did not write found by its text and font,
  then what is left matched against the writes. It is a multiset and never a
  position, because generation does not keep page order (a promoted line is last
  in the session and first in the saved page, measured 2026-10-05 on PDFium
  155.0.8044.0's Linux build). The check is on the one route from an edited page to
  bytes, so no command can skip it and none declares what it touched. A text
  object the edit did not write that is missing or changed refuses the edit at
  step `read-back`, and nothing is saved; a write that reads back differently is
  `text-not-writable`, naming the characters. Every refusal of a native call
  names one of eight steps (`open`, `page`, `object`, `set-text`, `matrix`,
  `generate`, `save`, `read-back`) and the number PDFium answered, and the host
  forwards both rather than discarding the cause.
- **A declaration is not an implementation, and they are separate modules**
  ([ADR-0026](DECISIONS/0026-a-declaration-is-not-an-implementation.md)). What a
  command *is* — its writer of record, its invertibility, its undo strategy, its
  reproducibility, its replay strategy — is declared in a module that imports no
  implementation and therefore reaches no engine. The functions are composed
  onto that declaration in a second layer, imported only by the executor that
  runs them.

  **One declaration in two layers, never two tables.** A command is declared in
  exactly one place, and a kind declared without an implementation does not
  compile — the same rule that already forbids a second spec table, applied to
  the split rather than violated by it.

  The reason is measured rather than aesthetic: every routing consumer reads
  `spec.writer` and nothing else, and `apply`/`capture`/`invert` have gone
  through the registered writer since [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
  Decision 10. So a value import of the spec table bought routing and paid for
  a 46 MB native binding, and had done since the day Decision 10 landed. **An
  edge can outlive the reason for it, and nothing about the code looks wrong
  afterwards** — which is why this is stated here rather than left as a
  refactor somebody may undo.
- **Text inside Form XObjects** (how Office and InDesign emit text): implement
  **normalize-then-edit** — on first edit of such a page, promote the XObject
  content into the page content stream with its matrix composed in, then edit in
  flat space. A hand-rolled content-stream parser is the **last** resort,
  permitted only after normalization provably fails a corpus case, and then
  quarantined behind one interface with an ADR.
- **The text substrate owns the engine's OPTIONS and implements no clustering**
  ([ADR-0034](DECISIONS/0034-the-text-substrate-owns-the-engines-options-not-its-own-clusterer.md)).
  Glyphs into lines and lines into reading order is MuPDF's structured text, and
  exactly one kernel module names the `fz_stext_options` flags — so editing,
  Excel export, search and extraction cannot ask the engine different questions.
  `FZ_STEXT_SEGMENT` is **on**; `FZ_STEXT_TABLE_HUNT` is **off** and is a
  per-consumer opt-in that owes its own reading; **`FZ_STEXT_PRESERVE_IMAGES` is
  on from 2026-09-10**, because *this page has no text* and *this page is a
  picture of text* are otherwise the same empty reading, and D6's first row is
  the difference between them. It is part of the one option set rather than an
  opt-in for a reason the alternative makes clear: a second read would answer
  the attribution from a different walk than the lines it explains.

  **It is not inert, and that is measured rather than assumed.** Over the
  corpus, characters and every line boundary are unchanged, and **positional
  reading order moved on two of the six documents carrying text** — 28.2% to
  46.6% against PDFium on one, 14.9% to 13.2% on the other. The mechanism is
  `SEGMENT`: an image is a region, so a page holding one segments differently
  once the engine can see it. On a page with pictures, selection order and
  search-result order may therefore differ from what this build produced before
  that date.

  Measured 2026-09-02 on MuPDF 1.28.0, against fixtures whose correct grouping is
  a fact about the generator rather than an opinion of the thing under test: the
  engine's lines never merged across a gutter at 268pt **or** 60pt; `SEGMENT`
  turned row-major reading order into column-major at both widths and left
  single-column prose unchanged; `TABLE_HUNT` split one prose line into two,
  inventing a table, and undid `SEGMENT`'s ordering.

  **`TABLE_HUNT` is now measured against real documents too — 2026-09-10,
  `npm run proof:lineagreement` over the eleven-document corpus.** Asked for
  `segment,table-hunt` instead of `segment` and scored against the same
  independent PDFium reading: **two of the six documents carrying text change at
  all**, at −1.5 and −17.5 points of line agreement, and **none improves**. A
  constructed 3×3 grid is the control — its two readings differ, so a row of
  zeroes is the option finding no table rather than the option not reaching the
  engine, which produce the same output.

  **And the negative delta is not by itself the reason, which is the part worth
  carrying.** `TABLE_HUNT` exists to emit cells, and a cell is not a line, so
  lower agreement with a line-oriented reader is partly the option working. What
  makes it a loss **for the shared read** is that its consumers — the text layer,
  search, spell check and word count — read lines; the one consumer that wants
  cells, Excel export, takes its own `table` read below. The per-consumer opt-in
  therefore rests on a reading rather than on nobody having taken one.

  **Correction, 2026-09-17: that reading asked the engine a question its own
  table consumer does not ask** ([ADR-0073](DECISIONS/0073-a-table-is-the-engines-table-read-asked-as-its-own-table-writer-asks.md)).
  MuPDF's CSV writer sets `vectors` and `accurate-bboxes` beside `segment` and
  `table-hunt`, and `stext-table.c` proposes a table for every raft of vectors —
  so without `vectors` a ruling line proposes nothing, and on six generated grids
  every table came back two columns wide. The figures above stand as a measurement
  of `segment,table-hunt`; they are not a measurement of the engine's table
  finding, and they are not what the opt-in below rests on.

  **A third per-consumer read, `table`, from 2026-09-17** (ADR-0073): the shared
  set plus `vectors`, `accurate-bboxes` and `table-hunt`, the CSV writer's set
  taken rather than re-derived. Measured on MuPDF 1.28.0: all four ruled
  generated grids exact, both unruled ones still two columns wide, and on the
  corpus none of the lists, the two-column article or the résumé that
  `segment,table-hunt` alone read as tables. Excel export is its consumer; it is
  never part of the shared set, and its JSON goes through the same walk.

  **A second per-consumer opt-in, `structured`, from 2026-09-14**
  ([ADR-0065](DECISIONS/0065-a-tagged-documents-structure-is-the-engines-read-on-its-own-request.md)).
  It makes MuPDF follow a tagged document's structure tree, which is what the
  reading-order inspection reads and exactly why no shared consumer may take it:
  on 5 of the 8 corpus pages carrying text in tagged documents, tree order differs
  from stream order. The structure read asks for the shared set **plus** this one
  option, so it differs from the substrate's read by one named member, and its
  JSON is parsed by the same walk rather than a second reader.

  **This supersedes `BUILD-PROMPT.md` Part E2's mechanism and keeps its
  purpose.** E2 asks that clustering exist once so no consumer re-derives it with
  constants *"required to mirror exactly"*; owning the options achieves that more
  strongly than owning an algorithm, because there is no algorithm for a second
  consumer to copy. **A second set of stext options anywhere is the K.0
  regression E2 names**, in the place the mechanism actually lives.
- **A writer's `apply` takes ONE NAMED REQUEST, and every field is required**
  ([ADR-0069](DECISIONS/0069-a-writers-apply-takes-one-named-request.md),
  2026-09-16). `CommandExecution<W>.apply` is called by the bus and implemented
  six times — twice locally per engine, twice remotely, and delegated at the
  composition root — and it carried four positional parameters of which the last
  two were optional. **A function that ignores trailing parameters is assignable
  to one that passes them**, so every delegate, dispatch and remote half along
  that chain could drop `source` or `reads` and compile. One did, from
  2026-08-31 to 2026-09-16: `composition.ts`' live writer forwarded
  `(session, command)`, and **every command that copies from a second open
  document reached the engine host with no source** — Merge PDFs, Insert from
  PDF, Replace page and Import page as OCG layer, four rows that read *done* and
  had never worked in the running application.

  The seam now takes `ApplyRequest<W, K>` — `{ session, command, source, reads }`
  with all four **required**, `source` and `reads` typed `| undefined` rather
  than declared optional. Under `exactOptionalPropertyTypes` a caller that omits
  one does not compile, so the illegal state is unrepresentable rather than
  caught (B5): a forwarding delegate has one thing to forward, and dropping a
  field is an edit somebody has to write down.

  **What this does NOT close, stated because the guard is elsewhere:** `session`
  and `source` are the same type, so an object that names both and swaps them
  compiles exactly as the positional pair did. That is a wiring fact, not a
  shape fact, and the guard for it is
  `apps/desktop/src/compositionHost.test.ts`' case asserting which handle
  reached the host — the same kind of guard `pageMerge.test.ts` is for the
  `sources` axis's own one-way binding.

---

## 4. Undo, save, and versions

**The command log is the undo stack.** Each command records its inverse or is
marked non-invertible. Non-invertible commands (redaction, flatten, encryption,
OCR embedding) force a **checkpoint** — a byte snapshot taken before execution.
Checkpoints also occur every N commands to bound replay depth. Undo restores the
nearest checkpoint and replays forward minus the undone command.

**Undo moves over a STEP, which is one entry unless a command joined the one before it** (amended 2026-10-08,
[ADR-0200](DECISIONS/0200-commands-the-person-made-in-one-gesture-are-one-undo-step.md)). A gesture that is a loop of
commands — a document translated page by page — is recorded as entries that each join the previous one, and undo and redo
take the whole step: a step of terminal entries is undone by one restore of its first entry's checkpoint. A command joins
only when its caller names the version the previous command produced and the document is still there, so another command in
between is never swallowed.

**Every command answers the pages it changed** (amended 2026-10-23,
[ADR-0262](DECISIONS/0262-a-command-declares-the-pages-it-changes.md)). Each kind's declaration says it — all pages,
none, a rule from the command, or reported by the writer — in the new version's numbering, and `document.execute`,
`document.undo` and `document.redo` answer it as `changedPages`; undo and redo answer the declaration of the entry they
step over. **Only a declaration the per-kind drawing check covers may name fewer than all pages**, since one that names
too few leaves an old page on screen; every other kind declares all. The page surfaces redraw only the pages changed
since the version each was drawn from, and all of them across a version the renderer did not hear of.

Memory is **one document; checkpoints are files** (amended 2026-09-29,
[ADR-0121](DECISIONS/0121-main-never-holds-two-images.md)). It read *"one document plus a
few checkpoints"*, and measured, one checkpoint of a 1× image is 2× — over §9.17's 1.5× the
moment it exists. A checkpoint is made from the file the engine host writes and moved into a
per-document directory in `main`'s own storage; it never passes through `main`'s memory, and
a restore copies it to the host's snapshot directory. **A new canonical image arrives as a file
too**, and replacing the image releases the old buffer as it switches the record to serve from
that file, so `main` never holds two. The rejected alternative — full-byte snapshots rationed by
a memory budget — has a worst case of several resident copies of a large file. **An image that
would pass the ceiling with the others resident is held in that file instead of memory**, at open
and at every replacement, so a document is never refused for its size; a warm range from the file
measured what one from memory costs (amended 2026-10-04,
[ADR-0165](DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md)).

**Every command declares two independent things, and conflating them is a
defect.** Invertibility answers *can this be undone*; reproducibility answers
*does repeating it produce the same result*. They are orthogonal, and a command
may be either, both or neither.

| | reproducible | **not** reproducible |
|---|---|---|
| **invertible** | records **intent** — replayed by re-execution | records **effect** — replayed by re-applying stored bytes |
| **not invertible** | records intent, plus a pre-execution checkpoint | records effect, plus a pre-execution checkpoint |

A command is **not reproducible** whenever re-executing it would produce
different bytes: digital signing stamps a timestamp and signs over an exact byte
range, OCR output changes with the engine version, AI operations are
nondeterministic by design, and PDF object identifiers are frequently random.
Such a command **records its effect rather than its intent**, and replay
re-applies that stored effect verbatim instead of re-running the operation.
Where the effect is a value an apply was handed, that value is stored
(`stored-effect`, OCR); where it is the document itself, the image the apply
produced is stored and redo installs it, and the entry keeps nothing of the
command but its kind (`stored-result`, signing, amended 2026-10-04,
[ADR-0162](DECISIONS/0162-a-command-whose-effect-is-its-result-is-redone-from-that-result.md)).
A reproducible command whose intent carries a password keeps that intent out of
the log: the bus holds it in memory beside the entry, the entry keeps the kind
alone, and redo and replay re-run the held command (`reapply-held-intent`,
protection, amended 2026-10-05,
[ADR-0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md)).

This is stated before the first command exists because Stage 6 OCR and Stage 7
signatures both depend on it, and a log that assumed re-execution would have to
be rewritten rather than extended. Invariant 22's "no mutation may exist only on
the handle" is satisfied either way — by intent that can be re-run, or by an
effect that can be re-applied.

**Save is one pipeline:** flush each writer of record once → atomic write (temp,
fsync, rename, Windows `EPERM`/`EBUSY` retry ladder) → stamp saved version. **The
backup of the file a save replaces is written for every save except a removal's, in
Monstera's own data folder and never beside the person's file**
([ADR-0198](DECISIONS/0198-backups-live-in-monsteras-own-data-folder-keyed-by-the-files-canonical-path-and-nothing-is-written-beside-the-file.md))**:**
`saveDocument` takes `backups: 'keep' | 'none'` as a required argument, and the
DOCUMENT says which: `DocumentContext` records that a removal-purpose command was
applied since the file was last written (set by the bus on execute and redo,
cleared by `markSaved`), because an engine session's mark does not survive the
rebuilds a restore, an adopt or a host restart perform
([ADR-0139](DECISIONS/0139-a-removals-save-deletes-the-backups-monstera-made.md)).
A backup of the file a redaction replaces is a copy of what it removed, beside
the redacted file. **A removal's save deletes, permanently and unasked, every older
copy Monstera made**: the backups beside the file that main's ledger records by
file identity, and the document's undo copies. A file with a backup's name that
Monstera did not make is kept, and the save's confirmation names it. **The same
save renews the copies Monstera keeps of the open document**: its engine sessions
are opened again from the file just written, before the old ones are released, so
the host's snapshot of the document as opened goes (a file that opens only with a
password keeps the old session and its snapshot until close), and the Recent
picture is deleted and taken again. A copy written
while a removal is pending keeps no backup of the file it replaces
([ADR-0164](DECISIONS/0164-a-removals-save-also-renews-the-hosts-copy-and-the-recent-picture.md)).

**The pipeline has one mode, and the purpose of the save chooses it** — never a
default, never a setting ([ADR-0008](DECISIONS/0008-save-mode-is-determined-by-purpose.md)):

| Purpose | Mode | Why the format forces it |
|---|---|---|
| Removal — redaction, sanitize, flatten, encryption change, metadata scrub, password removal | **Full rewrite with object GC, zero prior revisions** | An incremental save appends; earlier revisions stay readable by walking the xref chain, so the un-redacted content is recoverable (invariant 19) |
| A digital signature must survive | **Incremental** | A full rewrite changes the byte ranges the PKCS#7 signature covers, invalidating it |
| Everything else | **Full rewrite, for now** | Conservative default; whether incremental should take over is an open question with a stated list of what must be executed to close it (ADR-0008) |

Every command that reaches the save pipeline declares which row it falls under.
A command whose purpose is removal cannot be added without classifying it.

**AND THE REMOVAL ROW'S COLLECTION HAPPENS WHERE THE BYTES ARE MADE, NOT WHERE
THEY ARE WRITTEN** ([ADR-0045](DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md),
2026-09-07). `saveDocument` takes a `flush` and writes what it is handed, so it
cannot collect bytes that reach it already serialised — and the disk save is not
the only thing that emits a document's bytes. A command declares
`purpose: 'ordinary' | 'removal'`, and the adapter that owns its session records
that a removal was applied and collects from then on — `EngineWriter.serialise`
takes no mode.

**The purpose being read is the SESSION's, not the executing command's.** A
live-session mutation produces no bytes of its own — §2 above — and MuPDF
collects at write time with no in-session equivalent, so the orphans a removal
unlinks live in the session from that command until the session closes. The
adapter that owns the session therefore records the removal when it is applied,
and every serialise of that session collects from then on: the checkpoint the
next command mints, the disk save's flush, save-a-copy, extract, export. The
transition is one-way, because a document that has had content removed does not
stop having had it. Letting each of those call sites decide for itself is B3a's
several opinions rather than a list of bugs, and asking them to pass a purpose
is the same rule with five chances to forget it.

Measured, and it is why this is stated rather than assumed:
`bake(false, true)` unlinks nine widgets and `saveToBuffer('')` writes all nine
out again — the object count **grows**, 49 to 55, and every flattened field's
value stays readable to anything walking the cross-reference table instead of
the catalog. That is invariant 19's mechanism arriving by a route ADR-0008 did
not name: not an incremental save leaving a prior revision, but a full save
carrying orphans.

**AND IT WAS NEVER ONLY A REMOVAL'S, so every full save collects since
2026-10-03** ([ADR-0151](DECISIONS/0151-every-full-save-collects-and-a-deleted-page-takes-its-fields.md)).
Measured that day: a deleted page, the widgets on it and their answers, and a
field `deleteFormFields` removed, were all written out by the plain save. A page
delete also removes its pages' widgets and prunes the field tree, by the calls
`deleteFormFields` makes, because until then `/AcroForm` still named the
widgets and each widget's `/P` kept the deleted page reachable. A collecting
save re-encodes a foreign annotation exactly as the plain one did, so the
divergence set below is unchanged.

**AND A PAGE THAT LEAVES TAKES EVERY REFERENCE TO IT, since 2026-10-04**
([ADR-0155](DECISIONS/0155-a-page-that-leaves-takes-every-reference-to-it.md)).
The widgets were one kind: measured that day, twenty-two kinds of reference
(an outline entry, a link, a named destination, `/OpenAction`, a structure
element's `/Pg`, an article bead, a reply's `/IRT`, an action chain's GoTo and
`/AcroForm /CO` among them) each kept the deleted page and its text in a
collecting save, and drew a bookmark or link that goes nowhere. So one function,
run in the same apply after the page tree is rewritten, clears each kind the way
its own structure says, for every command after which a page may be outside the
document (delete, replace, merge, *Insert from PDF*, the undo of an insert or a
duplicate, an extract's new file); a replaced page's destinations follow its replacement, and
a walk from the trailer nulls any reference the list does not know. An appended save, a signed document's,
keeps its earlier revision whole by construction, and that is ADR-0149's
question rather than this one.

Save invariants (hard-won; each has a mechanism):

- **A save never rewrites annotations it did not author.** `srcRef` marking is
  a **private key on the annotation's own dictionary**, `/Monstera_Authored`,
  written where an annotation is created and read where the walk lists one
  ([ADR-0043](DECISIONS/0043-an-annotation-this-build-wrote-carries-a-private-mark.md)).
  **The scheme is one-sided by construction**: we may not write onto an
  annotation we did not author, so nothing can ever be marked foreign, and
  *foreign* is the absence of the mark. It is **provenance, not permission** —
  a person erasing or moving an annotation another application wrote is doing
  what the tool is for; what this forbids is the pipeline touching an object
  the person did not aim at.
  **Byte-identity was measured on 2026-09-06 and it does NOT hold; text-identity
  does.** Against MuPDF 1.28.0, a plain save of an untouched document re-encodes
  **two entries of ten** — a literal with balanced parens `(see (this))` comes
  back `(see \(this\))`, and an ASCII hex string `<414243>` comes back `(ABC)` —
  and touches nothing else, UTF-16BE hex strings included. No foreign annotation
  loses a key, a value or a character. The divergence set is **pinned** by
  `foreignAnnotations.test.ts`, so a version that stops re-encoding or starts
  re-encoding something else is a red build rather than a silent move in what
  this invariant means. That was item 4 of
  [ADR-0008](DECISIONS/0008-save-mode-is-determined-by-purpose.md), executed;
  what it does **not** settle is the save-mode default, because a re-encoding is
  still a byte change and anything covering those bytes breaks — which is why a
  signature-bearing save is already routed to an incremental one.
- **Page reordering rewrites the page tree in place.** Rebuilding into a new
  document drops `/AcroForm`, `/Outlines`, `/Names` and `/OCProperties`.
- **A PDFium edit is a whole rewrite, and on a signed document it is asked
  first.** `FPDF_SaveAsCopy` runs with flags `0`, a full rewrite; measured
  2026-09-09, an unedited save changes no rendered pixel on the corpus. So the
  seven PDFium commands each answer a whole document, and a whole document
  breaks every signature in it. A command routed to PDFium, and a removal,
  breaks a signature; before either runs on a document that carries one, the
  person is asked — *work on a copy*, *edit this document*, or *cancel* — and
  nothing changes until they answer
  ([ADR-0149](DECISIONS/0149-a-signature-is-appended-and-an-edit-that-breaks-one-is-asked-first.md)).
  **A signature is itself appended**, so a second one covers the first.
- **A certified document is changed only as its certifier allowed, and
  otherwise as a copy**
  ([ADR-0291](DECISIONS/0291-a-certified-document-is-locked-to-what-its-certifier-allowed-and-worked-on-as-a-copy.md)).
  One reader, in the MuPDF host, answers a document's certification from
  `/Perms /DocMDP`. Every command declares what it changes, a fourth axis of
  `CommandDeclaration` — `changes: 'form-fill' | 'signature' | 'comment' |
  'document'`, total over the union and not derivable, since filling a field and
  redefining one share writer, purpose and walk — and one constant says what each
  level allows. It is asked in the lane before the bus runs and before ADR-0149's
  question, and a command the level does not allow answers `certified` with
  nothing changed; agreeing to break signatures does not pass it. The copy a
  change is made on is staged with its certification removed and written whole,
  so it carries no seal it breaks. A signed document's save is appended, and a
  save whose append cannot be taken answers `append-refused`, offering a whole
  copy and, on an uncertified document only, a whole save.

---

## 5. The IPC contract — one definition, four generated surfaces

`packages/contract` defines every **renderer-facing** channel exactly once, with
a zod schema per params and result. Generated or type-derived from it:

1. the `ipcMain` registration — **exhaustive; an unhandled contract entry is a
   compile error**,
2. the preload bridge,
3. renderer types,
4. the browser-shim stubs, which must implement the full contract or fail to
   compile.

**All validation happens once, in the generated boundary wrapper.**
Hand-writing the same channel in several places drifts silently and surfaces at
runtime.

**AND THERE IS A SECOND DIRECTION, declared the same way** (amended 2026-09-17,
[ADR-0082](DECISIONS/0082-main-may-push-on-declared-event-channels.md)). `main`
may **push** to the renderer on an **event channel**, and an event registry
beside the channel registry gives each one an id and a zod schema, bounded like
every payload. The bridge gains `subscribe(channel, handler)` and nothing else;
an event is addressed to a subscription the renderer opened and one it did not
open is dropped; and work is stopped through an `invoke`, never by ignoring
events — an abandoned subscription that left the work running is a person
pressing Stop and paying for the rest of the answer. Stage 9's assistant is why:
a provider streams, keys never leave `main`, and §9.27's CSP gives the renderer
no network to ask for itself.

**AND ONE PRELOAD CHANNEL, for a dropped file** (amended 2026-09-24,
[ADR-0099](DECISIONS/0099-a-dropped-file-is-opened-by-the-preload-and-its-path-never-reaches-the-page.md)).
The bridge gains `openDropped(file)`: the page hands over the `File` a drop gave
it, the preload resolves it with `webUtils.getPathForFile` and asks main on
`document.openDropped`, and the page receives what `document.open` answers.
**The path never reaches the page.** That channel is declared and validated like
every other, and **the page cannot reach it**, by two mechanisms that answer two
different questions. The page's client is typed over renderer channels only, so
page code cannot name it at compile time; and **the bridge's `invoke` refuses a
preload channel's id**, because `invoke` is a raw transport that forwards any
string — without that refusal, page script could send `document.openDropped` a
path of its own spelling, and the type would stop nothing at runtime (amended
2026-09-25). The ids it refuses are the contract's own list, the one main
registers from. A `File` built in script has no path, so the one route left,
`openDropped`, cannot be handed a forged one.

**AND A DECLARED FAILURE MAY CARRY A DECLARED DETAIL** (amended 2026-10-05,
[ADR-0169](DECISIONS/0169-a-pdfium-rewrite-is-saved-only-when-it-reads-back-as-edited.md)
Decision 4). A failure is still a code, and `internal` still carries only its
incident id. A code may also carry one detail, declared once for that code on
every boundary: its type beside `Failure` in `@monstera/shared` and its schema in
`@monstera/contract`, which `satisfies` the type. `Failure` and
`DeclaredFailure` require the detail for a code that has one and forbid it for a
code that has none, and the boundary validates it with the code in both
directions. **A detail is never text a native library produced**: an enum, a
bounded integer, or characters the person typed. Two codes carry one:
`text-not-writable` names the characters a font cannot show, and `edit-refused`
names the step that refused and the number PDFium answered.

**AND THE RENDERER'S CLIENT ANSWERS ONE FAILURE OF ITS OWN** (amended 2026-11-12,
[ADR-0294](DECISIONS/0294-a-refusal-for-a-document-this-window-closed-is-the-clients-own-code.md)).
Where `main` answers `document-not-open` for a document this window has already
sent `document.close` for, the client answers `document-closed-here` instead.
The code is never on the wire. The renderer's `ContractClient` carries it on
exactly the channels that declare `document-not-open`, and only
`closedHereClient` builds one, for the application and the browser shim alike.
`reportProblem`, the one door every report goes through, shows nothing for it,
and the command-problem dialog's props refuse it, so going around the door is a
compile error. A document `main` lost while this window still shows it is still
`document-not-open`, and is still said.

The worker protocol takes the same shape, and the **intended** vehicle is one
`defineWorkerContract` helper shared by both hosts. *That helper does not exist
yet* (finding XX-1, 2026-08-22). This paragraph asserted it in the present tense
from the founding record onwards, and two ADRs then reasoned from it as though it
were built. What carries the discipline today is `channel()` plus
`wrapHandler`/`wrapHandlers`/`createClient` in `packages/contract`, with
`frame.ts` beneath them for the byte-stream transport the engine host needs.
Whoever writes the worker protocol either extends those or builds the named
helper on top of them; what is settled either way is that there is **one**
validated-boundary discipline and not a second (B3a).

**A channel's DEFINITION lives where its schemas may live; the discipline is
what is shared** ([ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
Decision 11, 2026-08-26). The word *renderer-facing* above is doing work: the
engine host's channels are declared in `packages/kernel`, not here, and the
reason is a rule this document's own contract package already states.
`commands.ts` says inverses *"stay kernel-only: they carry structural prior state
the renderer must not see"* — and the host's `capture` channel answers with
exactly that prior state, so its result schema cannot be declared in the package
the renderer imports. Kernel is where both halves of the engine host run, so the
declaration is still exactly once and still through `channel()`, `wrapHandler`
and `frame.ts`. What would be a second discipline is a hand-validated boundary,
not a channel map in the package whose types it carries.

Errors cross every boundary **structurally**
(`{name, message, stack, cause}`), never as a bare string. Silent `catch {}` is
banned except with a comment stating what is swallowed and why that is safe.

**The engine host's pipe is a trust boundary, and it registers into this
discipline rather than beside it**
([ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)).
Invariant 25's stated threat is code execution *inside* the host, so everything
arriving over that pipe is attacker-controlled and the parser is ours. That
obligation was identical with a `MessagePort`; what is new is the **wire
format** — a byte stream needs framing, and framing is where a hostile peer gets
its first move, before any schema is consulted. A framing layer beneath the
contract is a transport. **A second validation discipline beside the contract is
the defect** (B3a), and no host protocol may introduce one.

**That pipe carries JSON, so it has no byte type, and a command that must carry
bytes travels the door the document already came through**
([ADR-0044](DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
Measured 2026-09-07: `host/client.ts` frames
`JSON.stringify({ id, channel, params })` and `host/runtime.ts` parses it, so a
`Uint8Array` arrives as an object of numeric keys and every schema that demands
one refines it away — at an encoding cost of 8.4×. `ENGINE_HOST_FRAME_MAX_BYTES`
is the *second* wall and raising it moves neither.

A command declares **`asset: 'none' | 'bytes'`** on the seam, beside `sources`
and `reads`. The member was spelt `'image'` until 2026-09-08 and the axis was
never about images: the question it asks is *does this command carry bytes the
wire cannot express*, which is a fact about the transport and not about the
payload's content. Nothing branched on the member — the transport tests
`asset === 'none'` — so the label could stay narrower than the concept
indefinitely without anything going wrong, which is exactly why it is corrected
by name rather than reused. Main writes the bytes into the session's `snapshotDirectory` — the
directory `engine/open` already grants the host READ on, and the one the
document itself arrives through — `engine/apply` carries the name beside a wire
form of the command with that field absent, the handler reads the file and calls
the same `apply` every local caller calls, and main deletes it when the call
returns. **The wire form is derived from the declarations**, never written
twice; two hand-kept schemas for one command would be a second opinion about
what a command is. The asset moves in the direction the host may only read, so
it grants the contained side nothing, and the command in the log still holds the
bytes, so undo, redo and `reproducible` are unmoved. Declared per command rather
than spilled by size, because a threshold is *"a generous maximum … one that
quietly accommodates the payload nobody decided to send"* — the frame constant's
own sentence, about itself.

---

## 6. Renderer architecture

**State is per document.** A store instance per `DocId`, created on open,
dropped on close. Tab switching changes which store the UI reads — nothing is
snapshotted, restored, or re-parsed.

**So is the view** (amended 2026-10-01,
[ADR-0129](DECISIONS/0129-an-open-documents-view-lives-until-it-closes.md)).
Each open document's page area — its parser, its slots at their measured
sizes, its scroll offset — is mounted from open to close. The one on show is in
flow; the others lie over the same box, laid out and hidden, and share every
prop that decides layout so that bringing one forward changes which is shown and
re-fits nothing. A background view acts on nothing and reports nothing into
the shell's state, and **draws nothing**: it mounts no page canvas and no
thumbnail, so its pixels and decoded images are given back, and the pages in its
margin are drawn again from the kept parse when it comes forward (corrected
2026-10-14, ADR-0129, run 4 item 13c).

**A view behind for a minute is parked** (corrected 2026-10-17, ADR-0129,
addendum 2 item 4): where no command has applied to its document and none is in
flight, it mounts nothing, so its parser, worker and layout are given back too;
its store and its engine session are kept. Shown again, it is rebuilt hidden at
its store's page and zoom and comes forward when its viewport is drawn. This is
the one route by which a document already open is parsed again, and it is
taken only for a document that has nothing to lose.

**A window with no document gives its renderer back** (amended 2026-10-17,
[ADR-0252](DECISIONS/0252-a-closed-and-idle-window-gives-its-renderer-back.md)):
the last close sends Chromium's memory-pressure signal, and after a minute with
no document, no dialog, no work in flight and no input the renderer asks
`app.releaseMemory`, which `main` answers, only with no document open and one
opened since it last loaded, by giving the window a NEW renderer process —
never a reload in the old one, which keeps what the old page held (corrected
2026-10-18). **And a renderer that ends is
reloaded and given its documents back** (amended 2026-10-17,
[ADR-0253](DECISIONS/0253-a-failure-is-called-out-of-memory-only-when-that-is-proven.md)):
`document.held` answers what `main` holds, and a failure is called *out of
memory* to the person only where `main` has the evidence.

**The view on show holds pixels for the pages in use, under one limit**
(amended 2026-10-15,
[ADR-0247](DECISIONS/0247-page-pixels-are-held-for-pages-in-use-under-one-memory-limit.md)).
A page's canvas is mounted while it is on screen, and for the one page after
the last on screen; every other page keeps its slot and holds no pixels. Every canvas holding page pixels registers its
bytes in one ledger, `pixelLedger.ts`, against one limit, the *Memory for pages*
setting (Automatic is a quarter of physical memory, read in `main`); the page
ahead is drawn only within it, and a page on screen always is.

This makes an entire race class unrepresentable *by shape*: an async result
landing in the wrong document's state, and the next save writing one document's
content into another's file. There are no generation tokens to remember. Retain
a document-still-open check only where an async result can outlive its
document's close (invariant L10).

App-shell state (theme, active tab, panels, settings cache) is a separate small
store. **Never let a singleton store accumulate document state.**

**Registries drive the UI** (§7). `App.tsx` composes surfaces; it holds no
feature wiring, no dialog flags, and no large switch statements.

**Annotations use one geometry vocabulary.** Every annotation type registers a
geometry adapter (`bounds`, `transform`, `hitTest`) and a renderer; every tool
registers a controller (`begin`, `update`, `commit`, `preview`, `complete`). The
overlay is a dispatcher, never a monolithic switch stack. Adding a type touches
one adapter and one renderer. **`preview` is placed as `commit` is** (amended
2026-10-05, [ADR-0166](DECISIONS/0166-a-tools-preview-is-placed-as-its-commit-is.md)):
it is given the page and its transform, and may describe several boxes, so a
move or a resize shows each mark where the command will put it.

**A released mark is held in its FINAL LOOK until the page draws it** (amended 2026-10-21,
[ADR-0257](DECISIONS/0257-a-released-mark-is-held-in-its-final-look-until-the-page-draws-it.md)). What is held after a
release is drawn from the COMMAND by one function (`markLook.ts`), in the mark's own colour, width, fill, words and
picture, and held by one holder per page slot, which every route uses — the overlay, a text selection's markup, the
writer tools, stamps and signatures. It is dropped when the page presents a newer view, tiles included, in the same
task as the pixels; a moved or erased mark is left out of the view the gesture began on. Comment › Image, whose picture
the renderer never holds, is the stated exception.

**A page command is shown at once from the pages already drawn** (amended 2026-10-23,
[ADR-0261](DECISIONS/0261-a-page-command-is-shown-at-once-from-the-pages-already-drawn.md)). A rotate, move, swap or
delete becomes a page PLAN at dispatch — which page of the view on screen each slot shows, at what rotation — built by
one pure function (`pagePlan.ts`) and held by one holder per document; the main view takes each planned page from
the pixels already on screen, turned by quarter turns, and PDF.js only where none are held, and the strip and Organize
draw it from the view they hold, until the page shows the version the command produced. A planned page turns from
the view model's rotation AT THE VIEW'S VERSION — a rotate writes no bytes (ADR-0032) — never the model's at the
store's version, whose pages are not the view's. Undo and redo are planned from the inverse, except an undo of a
delete. Edit text's committed words stay in the editor until the page draws them. A field's design change has no
look ahead of its drawing: measured, it already met its targets.

**That list read `begin`, `update`, `commit → Command`, `cancel` until
2026-09-06, and three of its four entries were false** — found by the stage
audit at `909c388`, not by any check. `cancel` is deliberately **not** a member
(`registries/tools.ts`: the gesture is a value the overlay holds, so cancelling
is dropping it, and the member would be an empty body in twenty tools);
`preview` **is** one and was unnamed; and `commit` has been able to answer
`Promise<Command | undefined>` since the text box, because a tool whose intent
comes partly from a person cannot answer at pointer-up. Two of those changes
were made by commits in the range that this clause was never edited by.

**The shape is the transferable part.** `begin` and `update` stayed true, and a
reader checking the sentence checks the half that is still right — so a
four-item list with three wrong entries reads as correct. The amendment below
even quotes this clause in its *Supersedes* column, naming `cancel` among the
members it was superseding around, which is a correction restating the thing it
was correcting.

**A tool's pointer may depend on where it is over the page** (amended 2026-10-08,
[ADR-0201](DECISIONS/0201-a-tools-pointer-may-depend-on-where-it-is-over-the-page.md)). `ToolController` gains
`pointer(at, page, transform)`, a read for a point with no gesture in flight that answers `move` or a resize arrow, defaulted
to *the tool's own cursor* in `pointerPath` as `complete` is. The select tool answers it from the SAME hit test a press uses,
so the pointer never promises a resize a press would not make; the overlay writes it as an attribute, so a moving pointer
re-renders nothing, and a drag keeps what the press chose.

**A gesture may span several presses, and the TOOL says when it is complete**
([ADR-0042](DECISIONS/0042-a-gesture-may-span-several-presses-and-the-tool-says-when-it-is-complete.md)).
The clause above models a gesture as one press, some movement and a release,
which is what eight tools needed and what a polygon, a polyline and a cloud
cannot express: a second press restarted the gesture, a release ended it, and
there was no finish signal because for a drag the release *is* the finish. So
`Gesture` records its **presses** beside its path, and `ToolController` gains
`complete(gesture)`, asked at pointer-up — false keeps the gesture alive across
the release. **No existing tool implements it**: the shared `pointerPath` all of
them spread answers `true`, so *a release ends the gesture* stays the default.
Rejected were a second controller member for presses (five lifecycle members,
eight tools declaring that a subsequent press means nothing to them), deriving
vertices from the decimated path (a click and a slow drag through one pixel are
the same points), an optional member (a runtime branch standing in for a type,
and a misspelling gets the default silently), and a third `commit` return (the
lifecycle decision inside the function that builds payloads). The finish signal
is a **double press recorded by the platform** and interpreted by the tool, which
is the same division as everywhere here. `complete` is asked **only at
pointer-up**; a tool finishing on a move, a timer or a keystroke would need the
overlay to ask there too, and that is the stated trigger rather than architecture
written ahead of need.

**Words a person types are typed ON THE PAGE, and the page is asked for them**
([ADR-0154](DECISIONS/0154-words-are-typed-on-the-page-and-the-page-is-asked-for-them.md), amended 2026-10-04). A tool
or command that needs an annotation's words, a field's name or a link's address holds `write(request)` beside `ask`,
constructed with it, and the application draws the one pending request over its own page as an inline editor placed
through that page's transform: a *block* that Escape or a click outside finishes, or a *line* that Enter commits once
the dialog's own result schema passes and Escape abandons. Not a fourth `commit` parameter, since a command writes with
no tool in hand. A double-click with no gesture in flight is the controller's `reopen`, which `pointerPath` answers
with nothing; and a tool waiting for a press declares a `hint` the status bar shows, Escape with no gesture leaving it.

**An existing annotation is named by its place in the engine's walk, plus the
version of that walk** ([ADR-0041](DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md)).
A handle is `{ page, index }` where the index is a position in MuPDF's
`getAnnotations()` for that page and **not** in the page's `/Annots` array —
measured, the two differ by the number of widgets above it, because MuPDF filters
form fields out of that walk. One function mints and resolves, since *which
objects on this page are annotations* is the engine's rule and a second opinion
about it is a defect (§3a). A command naming an annotation carries the
`DocVersion` its walk was read at and is **refused** if the document has moved:
within one version the walk is a total order over a fixed set and an index is
unambiguous, across versions it is not an identity at all. This is the
range transport's rule at `:305` on a different noun
([ADR-0031](DECISIONS/0031-the-renderer-reads-the-document-by-demand-paged-ranges.md))
— a stale offset answered from new bytes builds a document out of two versions,
and a stale index answered from a new walk deletes an annotation out of two of
them. Handles are never written to the file and
survive no save.

**A selection survives a command that keeps the walk** (amended 2026-09-24,
[ADR-0102](DECISIONS/0102-a-selection-survives-a-command-that-keeps-the-walk.md)).
The contract's `KEEPS_THE_ANNOTATION_WALK` names the annotation commands that
leave every mark at its position and of its kind, adding and removing none —
placing, restyling and retexting — and the kernel proves each against the engine,
with removal and reply as the controls that do change it. After one applies to a
selection, the renderer re-reads the walk at the version it produced and selects
the same indices there; if the answer carries any other version, the selection is
dropped. Nothing about a handle's meaning across versions changes: this is a
version change whose walk is asked for again.

**Coordinates.** Five spaces exist — `PdfPoint` (y-up), `FitzPoint` (y-down),
`ViewportPoint` (CSS px), `XObjectPoint`, `RasterPoint`. They are **branded
types**; passing one where another is expected is a compile error. One
`PageTransform`, derived from the viewport transform and correct under `/Rotate`
and a non-zero CropBox origin, is the only converter; there is one affine
implementation in the codebase. **A lint rule bans bare y-flips** — an inline
flip silently assumes rotation 0 and a zero CropBox origin, the most expensive
recurring bug class in PDF UI code.

**CSS.** Design tokens in one global file; light/dark/high-contrast as token
remaps under `data-*` attributes; component styles in CSS modules; inline
`style={{}}` only for genuinely dynamic values.

### 6.1 Render quality — who draws the page, and why it stays sharp

**PDF.js draws every page the user sees.** It is presentation only and never a
source of truth (§3). **PDFium is an optional SECOND OPINION about how a page
looks, behind a setting — not a better one**, and **MuPDF** rasterises for print
and image export, where output goes to a file or a printer rather than to the
screen.

This sentence read *"an optional higher-fidelity rasteriser"* until 2026-09-10,
and **two measurements refuse the word**. `scripts/research/pdfiumRender.mjs`
(2026-09-08) found that the only metric available without a reference — each
engine against its own supersampled render — ranks hinting rather than accuracy,
so it cannot say which is better and neither can anything else here.
`scripts/research/pdfiumAgainstPdfjs.mjs` (2026-09-10) then compared the pair the
setting is actually about, pixel for pixel: **12.716 levels of mean difference
over inked pixels and 1.84% of the canvas differing.** They differ, materially;
difference is not quality.

**What the setting is for is therefore different from what this section said it
was for**, and that is the amendment rather than a wording change: a reader whose
document one rasteriser draws badly has a second one to try. That is a real need
and an honestly describable one. *Higher fidelity* was a claim the product could
not support, and a setting offering it would have been the display-only defect
with a settings entry on it — which is the objection `pdfiumRender.mjs` was
written to test and which it answered in the other direction.

Blurry text in a PDF viewer has one dominant cause, and it is not the engine:
**a canvas rendered at CSS pixels and then scaled up by the display.** On a 2×
display, a page laid out at 800 CSS px whose canvas backing store is also 800 px
is stretched to 1600 device pixels by the compositor, and every glyph edge is
resampled. It looks acceptable at 100% and progressively worse as the user zooms.

The rules that prevent it, all binding:

- **Render at exactly `devicePixelRatio × zoom`.** The canvas backing store is
  sized in device pixels and the CSS size in layout pixels; PDF.js is handed a
  viewport at that same scale. 1:1 device pixels, always.
- **Never supersample and CSS-downscale as a default.** Rendering at 2× and
  letting CSS shrink it *blurs* text rather than sharpening it — the resample is
  a low-pass filter. The `renderQuality` multiplier stays an explicit user
  setting, never an implicit workaround.
- **A CSS-stretched stale bitmap is permitted only transiently**, during a zoom
  gesture, and is always replaced by a true re-render (the two-tier zoom: instant
  stretch, then a debounced real render).
- **Above a zoom threshold, render tiles rather than whole pages**, so memory
  stays bounded at 400%+ instead of forcing a lower render scale.
- **Re-render on `devicePixelRatio` change** — dragging a window between a
  laptop screen and an external monitor changes it, and a canvas rendered for the
  old ratio is exactly the blurry case.

This is verified rather than asserted: the acceptance proof is a **perceptual
diff with a stated tolerance** at 100% and 200%, on 1× and 2× DPR, against
reference renders. Never an exact hash — a Chromium, font or driver update would
turn that red, and a flaky gate gets ignored, which is worse than no gate.

---

## 7. The registries — how every feature lands

A feature is finished when it is **registered**, not when it is wired.

**And when an article teaches it** (amended 2026-11-08,
[ADR-0290](DECISIONS/0290-a-feature-is-not-finished-until-an-article-teaches-it.md)). Every command the registry holds is
listed by a Help article that also says its name, and every setting the Settings dialog shows is named by one, or the id
is in `packages/ui/src/help/noArticleNeeded.ts` with its reason. A case fails otherwise, and also when an exemption has
stopped being needed. It proves an article exists and says the name, never that the article is right: that is why a
feature is run before it is described.

| Registry | Entry | Derives |
|---|---|---|
| **Commands** (`UiCommand`) | id, title (i18n key), icon, shortcut, `when(ctx)`, `checked?(ctx)`, `run(ctx)`, **`placements[]`**, **`feedback` — how a person learns it worked: visible, a toast, a result dialog, or none with a written reason; required (amended 2026-10-02, [ADR-0141](DECISIONS/0141-every-command-declares-how-a-person-learns-it-worked.md))** | ribbon, floating toolbar, menus, command palette, shortcut map, context menus, start-screen shortcuts, status-bar buttons, menu row's own buttons, the rail's foot |
| **Dialogs** | id, lazy component, props schema, **result schema** | one mount point, one focus trap, one Escape/backdrop handler, and the promise an opener awaits |
| **Settings** | id, type, default, category, i18n key, **a title per member of an enumerated setting**, **an unset title for a colour setting**, `secret?`, **`purpose?` — a text setting about the user names its autofill purpose, `name` or `email` (WCAG 1.3.5; amended 2026-09-27, [ADR-0116](DECISIONS/0116-a-text-setting-may-name-its-input-purpose.md))**, **`control?: 'ai-models'` — a choice whose options a provider answers, one per provider (amended 2026-09-28, [ADR-0117](DECISIONS/0117-an-ai-model-is-chosen-per-provider-from-the-fetched-list.md))**, **`runsLong?` — a text setting says whether its value is one read whole that runs long, required of every text setting and implied by a secret, so its field takes the row's width (amended 2026-10-04, [ADR-0157](DECISIONS/0157-a-field-whose-value-runs-long-takes-its-rows-width.md))**, migration | the entire Settings dialog — **one control per schema kind, a colour as a no-choice checkbox beside a colour input, a set of an enum's members as a box per member each refused where the schema would refuse the result (amended 2026-09-28), a secret write-only and never read back** ([ADR-0056](DECISIONS/0056-the-settings-dialog-derives-a-control-from-a-schema-and-a-secret-is-write-only.md)), **and a declared model list, fetched, a model without vision disabled where the choice reads images** — persistence, export (secrets excluded) |
| **Annotation types** | geometry adapter, renderer, kernel writer mapping | overlay, panel, persistence |
| **Tools** | controller (begin/update/commit/cancel) | toolbar, overlay dispatch |
| **AI providers** | id, models, validateKey, chat, vision? | onboarding, settings, assistant |
| **Update providers** | detect, check, apply/redirect | title bar indicator, update flow |
| **Import/Export formats** | id, extensions, direction, handler command | dialogs, file associations |
| **Cloud providers** | id, auth, list, fetch | cloud storage panel |

**A dialog that collects arguments ANSWERS the command that opened it**
([ADR-0038](DECISIONS/0038-a-dialog-answers-the-command-that-opened-it.md)).
Opening one is a question: the host hands the body a `resolve` callback, and the
opener awaits a promise that settles with the parsed result or with `undefined`
when the dialog was dismissed. The command is what dispatches, so the table's
first row stays the only place a mutation is wired — and the gate is structural
rather than a rule, because a dismissal produces no value to apply.

`resolve` is **not** in the props schema. Props keep meaning *the data this
dialog was opened with*, and a function never has to be described by a
validator — which is the hole a callback-in-props would open in the one surface
that has no other error path.

**A dialog may REPORT before it answers**
([ADR-0094](DECISIONS/0094-a-dialog-may-report-before-it-answers.md)). The body
also receives `update`, which hands the opener a result **without closing**;
`ask(id, props, onUpdate)` says where those go. Every update is validated by the
same result schema as the answer, and the opener still writes — so a surface
that applies as it is changed, which is what the owner's Settings design is,
keeps the mutation in the command. A dialog that never calls `update` is
unchanged.

**And the opener may REPLY to a report with new props**
([ADR-0158](DECISIONS/0158-an-opener-may-reply-to-a-report-with-new-props.md)).
`onUpdate` receives `reply(props)` beside the report; the props are validated
by the dialog's own props schema, reach only the dialog that reported, and the
mounted body keeps its state. So a question a body asks while open, such as
Settings' key check, is answered without closing the dialog, and the body still
has no client.

**Placements are part of the command, not of the surface.** A projection needs
data to project from, so every command declares where it appears:

```ts
type Placement =
  | { surface: 'ribbon';        section: SectionId; group: MessageKey; order: number; prominence?: 'secondary'; menu?: MessageKey;
      menuRuns?: 'last' }
  | { surface: 'quick-toolbar'; order: number }
  | { surface: 'context-menu';  context: 'page' | 'annotation' | 'selection' | 'tab' | 'field' | 'object'; order: number }
  | { surface: 'start-screen';  slot: 'primary' | 'shortcut' | 'footer'; order: number }
  | { surface: 'status-bar';    cluster: 'navigation'; side: 'before' | 'after'; order: number }
  | { surface: 'status-bar';    cluster: 'zoom'; side: 'before' | 'between' | 'after'; order: number }
  | { surface: 'status-bar';    cluster: 'chrome'; order: number }
  | { surface: 'menu-bar-commands'; tone: 'gold' | 'violet' | 'plain'; order: number }
  | { surface: 'rail';          order: number }
  | { surface: 'properties';    order: number }
  | { surface: 'certification-line'; order: number }
  | { surface: 'menu-bar';      menu: 'file' | 'edit' | 'view' | 'window' | 'help'; group: number; order: number;
      caption?: MessageKey; submenu?: 'recent' }
```

**The menu bar is a projection** (amended 2026-09-26,
[ADR-0107](DECISIONS/0107-the-menu-bar-is-a-projection.md)). A SECTION's menu is its ribbon section — every tool,
primary, secondary and a named menu's members, under its group's caption — so nothing is placed twice for it; the
application menus (File, Edit's own items, View, Window, Help) come from `menu-bar` placements. Every command with a
ribbon placement is reachable through the menu bar, and the registry REFUSES one that is not — a command whose only
ribbon placements are in Home must carry a `menu-bar` placement, since every other section is a menu (corrected
2026-09-26: this said *asserted as set equality*, and a registration rule checks the application's own registry every
time it is built). A menu lists every command and disables one whose `when` is false, where the ribbon hides it. A
command may say it is ON with `checked(ctx)`, pure and synchronous like `when`, and the menu draws it with its mark —
the current theme, layout, or a panel that is showing.

**A `menu-bar` placement may name a submenu** (amended 2026-10-03,
[ADR-0143](DECISIONS/0143-file-recent-is-the-menu-rows-own-value-control-and-main-keeps-ten.md)). File › Recent is
the menu row's own value control, as the status bar's page field is the bar's: its entries are the recent list, data
from main, read when the File menu opens and opened through the one recent-open route. Commands whose placement names
`submenu: 'recent'` are drawn inside it after the entries and a separator — *Clear list* is one — and the submenu sits
where its first member's `order` falls. Every placement naming a submenu names one menu and group, and the registry
refuses one that does not. A submenu's commands act on its values, so they are disabled while it holds none.

A command may carry several placements — Highlight legitimately lives in
Home › Quick tools, Comment › Markup, and the annotation context menu.

`SectionId` is exactly the eight sections of §10.3. The ribbon, floating
toolbar, context menus, start-screen shortcuts, the status bar's command buttons,
the title bar's, the rail's foot, the Properties tab's foot, a certified document's line (amended 2026-11-14,
[ADR-0295](DECISIONS/0295-the-certification-line-projects-the-commands-placed-on-it.md)) and the menu bar are all
**derived** from placements. **A
hand-maintained layout file for any of them is the second wiring place this
registry exists to forbid.**

**One context menu is a control's own, not a projection: the open text editor's** (recorded 2026-10-17, finding
VVVVVVV-21; decided 2026-10-06 in [ADR-0180](DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md)'s
correction of Decision 8, which landed in the feature commit and never reached this section). Its first section is the
replacements for the word under the pointer, a different set at every right-click, and a command per replacement would
register something that is not a command; so the menu belongs to the editor, as the status bar's zoom belongs to the
bar (ADR-0067). Its other verbs are not new: Cut, Copy, Paste and Select all are the Edit menu's through the one
`window.edit`, and *Add to the dictionary* is the spelling review's one `keepWord`.

**A key a person chose is a setting, applied before the registry is built** (amended 2026-09-27,
[ADR-0111](DECISIONS/0111-a-key-a-person-chose-is-a-setting-applied-before-the-registry-is-built.md)). A
command's `shortcut` has two writers once a person can rebind it: the registration writes the default, and the
setting `keyboard.shortcuts` writes the choice. They meet in ONE function, applied to the command list before
`CommandRegistry` is constructed, so every projection — the shortcut map, the shortcut list, the menu bar, the palette,
context menus — keeps reading `command.shortcut` and none of them learns there are two sources. A choice is
validated where it is made (a conflict names the other command; a key the platform, the input method or the
application's own navigation owns is refused) and never reaches the map unvalidated, because the map's conflict is
a throw at render. A command may declare further chords it also answers (`alsoShortcuts`), which the map holds
and refuses conflicts among exactly as it does the first. A chord is spelt from the key's POSITION for letters and
digits (`event.code`) wherever the layout's character is not one, and the plus key is `Plus`. While a modal dialog
is open the document-level dispatcher does nothing.

**A ribbon placement may be secondary, and the rail has a foot** (amended
2026-09-24,
[ADR-0098](DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md)).
The owner's design draws fewer tools per group than the registry places, and
says the rest fold into the group's *More*. `prominence: 'secondary'` makes a tool
one that folds **first**: a group's row is its primaries, then its secondaries,
and the width fold takes buttons from the end of that row, so a secondary is
drawn in the row when there is room and in the group's *More* only when there is
not (corrected 2026-10-02, the owner's answer). Absent means primary. A group
must hold at least one primary. A
command placed on `rail` is drawn at the foot of the section rail, below the
eight sections — the design's Settings gear — labelled in Ribbon mode and
icon-only in Studio.

**A ribbon placement may name a menu** (amended 2026-09-24,
[ADR-0101](DECISIONS/0101-a-ribbon-placement-may-name-a-menu.md)). Placements in one
group naming the same `menu` draw as one captioned button opening their commands,
the way *More* does with a name: the owner's Forms › Data is *Export* and *Import*
over six format commands. A menu is one primary unit of the row, and it does not
combine with `secondary`. (A menu that ran its last choice from its face,
[ADR-0241](DECISIONS/0241-a-ribbon-menu-may-run-its-last-choice-from-its-face.md), was
withdrawn on 2026-10-21 with Edit object, its only menu.)

**The Properties tab has a foot** (amended 2026-09-24,
[ADR-0102](DECISIONS/0102-a-selection-survives-a-command-that-keeps-the-walk.md)).
A command placed on `properties` is drawn at the foot of the right panel's
Properties tab while a selection exists and its `when` holds: the design's
*Reply* and *Delete*. The tab's controls edit the selection as they are used, and
with nothing selected they show the authoring settings.

**The menu row projects the application's own commands at its centre** (amended 2026-09-23,
[ADR-0095](DECISIONS/0095-the-title-bar-projects-the-applications-own-commands.md), and moved 2026-09-27,
[ADR-0113](DECISIONS/0113-the-applications-own-commands-sit-at-the-centre-of-the-menu-row.md)).
The owner puts Donate and Rate Us there, centred on the window's top row, and each is an ordinary
command — Donate opens a dialog, Rate Us the Store's review page. A placement names its `tone` — `gold` for Donate's
warm fill with a dark label, `violet` for Rate Us's violet fill (both filled since 2026-10-01, ADR-0113's
correction: every tone is drawn by one rule, its label solved by `onColor` at the point of use), `plain` for the
*Update available* notice, live since 2026-11-17 (ADR-0110's note) — because a bar deciding that
from a command's id is the layout table above, one field narrower; the tones are brand tokens and do not follow the
accent. Until 2026-09-27 these sat in the title bar, between the tabs and the search. **The
document tabs, the command search and the layout switcher are not commands**,
for the status bar's reason unchanged: each holds a value — the open set and the
active tab, the query, the current mode — and a command's `run` takes none. The
search is a field-shaped opener for `view.command-palette`, which is a second
surface for it and not a second writer.

**The status bar projects commands into three clusters, and each cluster's
positions are exactly the gaps between the bar's own controls** (amended
2026-09-14 and corrected 2026-09-15,
[ADR-0067](DECISIONS/0067-the-status-bar-is-a-projection-around-two-value-controls.md)).
§10.3 gives it page navigation — first / previous / an editable page field /
next / last — a zoom cluster — zoom-out · slider · zoom-in · percentage · fit
mode — and a toggle for the quick toolbar. The buttons are commands and are
projected. `navigation` places a command `before` or `after` the page field;
`zoom` places it `before` the slider, `between` the slider and the percentage,
or `after` the percentage, which is what renders §10.3's order exactly; `chrome`
holds the commands about the chrome and has no value control, so no `side`.
**The page field and the zoom slider are not commands**, because each takes a
value: they are the bar's own controls, and they write the same state the
commands change (the page through `jumpTo`, the zoom through the zoom state), so
there is still one owner of each. The percentage is a readout, and a readout
still has a position. Writing the buttons into the bar by hand would be the
second wiring place above; `StatusBar.tsx` lives in `packages/ui/src/surfaces`,
where `check:secondwiring` scans.

**The bar's start says only what the tool in hand does** (amended 2026-10-21,
the owner's R24; ADR-0159's correction withdraws its tips): the tool's own
instruction and the one sentence that Escape stops it, or a page number the
document does not have, and with no tool on, nothing. A sentence about anything
else in that line reads as part of the tool's instruction.

**The start screen projects commands into three slots** (amended 2026-09-15,
[ADR-0068](DECISIONS/0068-the-start-screen-projects-into-three-slots.md)).
§10.3 gives it one primary button under the hero, a grid of feature shortcuts
and a footer, so a placement names its `slot`: `primary`, `shortcut` or
`footer`. The footer's commands are the application's own — About, Settings,
the diagnostics log — which with no document open are otherwise reachable from
the palette alone. **The hero, the recent list and the footer's text are not
commands**: the logo, "PDF EDITOR" and the tagline, the recent files, and the
F1 hint, version and copyright are the screen's own content.

Chrome visibility is itself commanded: `view.toggle-quick-toolbar`,
`view.toggle-panel` and the layout-mode switch are registry commands, which is
what guarantees a hidden surface can always be restored from the palette or a
shortcut.

**Those two ids were written `view.toggleQuickToolbar` and `view.togglePanel`
until 2026-08-30, and the spelling is not cosmetic.** A command id is
`<domain>.<name>` — the same grammar as a `MessageKey`, lower-case and
dot-separated, hyphens inside a name — which is what every shipped id uses and
what `check:secondwiring` matches on to find a surface holding its own list of
commands. A camelCase id is invisible to that scan, so the law's own examples
described a shape the second-wiring check cannot see. Corrected in the body
rather than noted below it, because a reader copies an example.

`BUILD-PROMPT.md` Part C7 and M8 still spell them the old way and are not
edited — the founding record never is. **No amendment-log row is opened**,
because no decision changed: the grammar has been
[ADR-0029](DECISIONS/0029-how-the-registries-are-built.md)'s since the registry
was designed, and these were two examples written before it that nothing had
reconciled.

---

## 8. Cross-cutting services

- **Observability.** A rotating local log (`userData/logs`, capped, with a
  "Reveal log" menu item) is always on. It records problems; **Settings ›
  Advanced › *Detailed* adds one line per renderer request — its channel, its
  outcome and `main`'s milliseconds, and a command's kind — and never a
  parameter** ([ADR-0119](DECISIONS/0119-a-detailed-log-records-each-request-by-name-outcome-and-time.md)).
  Electron `crashReporter` **writes crash
  reports on this computer only** — `uploadToServer: false`, no submit address,
  nothing added to them — and is **on by default**, turned off in Settings ›
  Privacy (from the next start, since a started reporter cannot be stopped). At
  the start after a crash, the recovery offer asks whether to send the report:
  the Windows Share sheet with the report attached, beside the address to send it
  to and a Copy button, and a sentence that a report can hold fragments of the
  documents that were open. **Nothing is sent by the application**
  ([ADR-0109](DECISIONS/0109-a-crash-report-is-written-here-and-sent-only-by-the-person.md)).
  **No telemetry.** This is a privacy-respecting open-source app and its
  audience will read the network tab.
- **Recovery.** Crash-recovery sidecars for dirty documents, change-detected
  rather than timer-spammed, offered on next launch.
- **Chat history** ([ADR-0279](DECISIONS/0279-saved-conversations-are-kept-without-caps-each-in-its-own-file-and-history-reads-one-log.md),
  superseding ADR-0093's store and ADR-0277 Decision 6). **On by default**
  (`ai.save-history`); a person who turned it off stays off. `main` keeps **one
  history file per PDF**, `history/<place>.mhist`, named by a SHA-256 of the
  PDF's place so no path is in the clear. A file holds one section per
  **guard** (the PDF's first `/ID` string, or its size and write time where it
  has none, re-recorded by Monstera's own saves); each section is records
  appended one after another, a card per save and the turns added since, each
  sealed with AES-256-GCM under **one data key** that `safeStorage` wraps. A
  save appends; the first write a session makes to a file it did not leave at
  its present size walks the file's record heads to where the last whole one
  ends and cuts a torn tail, and every later write reads nothing (ADR-0279's
  first-write section); **opening a PDF reads no history**; History
  reads only the open PDF's file and shows the section whose guard matches
  the PDF now there. No cap on PDFs or conversations. Delete one rewrites the
  file without that conversation; History's *Clear all* removes the file and
  Settings › Privacy's *Clear chat history* removes every file, each asking
  first. **Only a PDF that is really gone loses its history** (the owner,
  2026-11-14): a section is removed **24 hours after the first check that finds
  its file not there in a folder that is**, checked only while the person is
  idle. A file there, whatever it is and whether or not it opens (a share lock,
  a password, a different PDF), keeps it, and so does a place that cannot be
  reached (an unplugged drive, an offline share, a missing folder): that pass
  decides nothing. The check reads no PDF, only the file's and its folder's
  `stat`.
  History saved by 1.1.2610.0 is moved over once, losing nothing. The renderer
  saves and lists by `DocId` and never holds a path, a key or a file name.
- **What reaches an AI provider, and who says so.** Document content goes to a
  provider **only when the person presses Send**, which is the explicit action.
  The provider is named before anything is sent by the **provider picker under
  the message box** (beside Send until the owner's review of 0.1.9.0 moved it
  out of the box, where it pushed Send off a narrow pane), which always shows
  the provider the next message goes to. There is
  **no separate consent line** in the assistant pane: the owner removed the
  *Asking about* line that restated scope and provider before Send
  (2026-10-01), so the picker is the naming and Send is the consent. What was
  sent is still recorded with each turn (ADR-0088, Decision 3), and the Help
  article says what a web-enabled ask sends. The chosen scope is drawn only
  in the open Context menu and announced in its name; the closed face reads
  *Context* (ADR-0088's correction of 2026-10-01 records that cost).
- **Native code arrives two ways, and they have different rules.**

  **Built from source by us.** MuPDF is fetched as source against a pinned
  SHA-256, compiled, and statically linked into `monstera_mupdf.dll` — a library
  this project produces. `mutool.exe` is **not** provisioned and **not** shipped;
  ADR-0010 withdrew it. The build records what it was built from and every
  script that loads the library refuses a stale one
  (`scripts/lib/shimBinary.mjs`). Because the linkage is static rather than a
  bundled upstream binary, the AGPL source offer covers the MuPDF version, our
  build configuration and the shim source — see ADR-0001's correction.

  **Downloaded as prebuilt binaries** (LibreOffice — a development provisioning
  only since 2026-09-22, never packaged, because Office import is deferred by
  [ADR-0092](DECISIONS/0092-office-import-is-deferred-because-libreoffices-pipe-cannot-be-contained.md) —
  `pdfium.dll`, and
  **Ghostscript from Stage 8 only** — it is not provisioned before the PDF/A-2b
  export that needs it, per [ADR-0013](DECISIONS/0013-pdfa-export-and-text-extraction-engines.md);
  a binary shipped for years before anything calls it is the wired-tools rule
  applied to components)
  are provisioned by a pinned, SHA-256-verified script: pinned version,
  host-locked download, size bounded independently of `Content-Length`, hash
  verified **before** any parser or unzipper touches the bytes. Spawned without
  a shell; `-dSAFER` for Ghostscript; isolated LibreOffice profile;
  kill-all-children on quit.
  The single implementation is `scripts/lib/fetchVerified.mjs`.

  **Where a component is found, and how a person sees it, since 2026-09-29**
  ([ADR-0122](DECISIONS/0122-native-components-one-resolver-a-pinned-manifest-status-and-verify.md)).
  Packaged, each lives read-only under the package's `resources/native/<component>/`, beside a
  `manifest.json` generated from the provisioning scripts' own pins — never under `app.asar.unpacked`, which an
  MSIX build does not need and the founding record assumed. One resolver in the shell answers every component's
  path, from that folder when packaged and from the launcher's variables in development; `entry.ts` alone reads
  `process.resourcesPath`, as it alone asks `app.getPath`. A person sees each component's version and state —
  verified, not in this build, or changed — in **Components**, and *Verify* re-hashes every file against the
  manifest. **Nothing is downloaded at run time**: a Store package's folder is read-only, so a fetched component
  would sit outside what the manifest and the package cover, and the one data set that was a candidate — the OCR
  models — is bundled (18 MB, the `fast` variant chosen for exactly that).

  **Who builds that layout, since 2026-09-29**
  ([ADR-0123](DECISIONS/0123-the-msix-is-assembled-here-and-packed-by-the-sdks-makeappx.md)).
  A packaging script, `packageMsix.mjs` beside the manifest generator, assembles the package's folder — the provisioned Electron runtime, the
  application's `dist/` and npm's production tree for the shipped workspaces, each native component hashed against
  its pin on the way in — and the Windows SDK's `makeappx.exe` packs it. **Nothing ships that does not resolve**: every
  literal bare import in the shipped JavaScript is looked up from inside the staged folder before packing, and one
  miss refuses the package. A test flavour carries the unsigned-install OID in its Publisher; the Store flavour
  refuses it. A packaged build reports its install channel as `store`. **Every pack tags the commit it packed**
  ([ADR-0276](DECISIONS/0276-every-packaged-version-is-tagged-and-about-links-its-tag.md)): `releaseTag` names the
  tag, the pack refuses a version whose tag is at another commit and pushes the tag it makes, and About's source and
  licence links open the running version's tag, which is that build's corresponding source.

  **An external converter is not an engine host** ([ADR-0063](DECISIONS/0063-an-office-file-is-converted-by-a-pinned-libreoffice-in-a-contained-process.md)).
  It is a program this build did not write, run once on one input, producing one
  output, and it holds no session and speaks no pipe protocol. What it shares with
  the hosts is invariant 25's containment, from the same AppContainer and job-object
  factory, generalised to launch a named executable with arguments, never copied.
  Its contract:
  - the executable comes from the provisioned tree, never `PATH` and never an
    installed copy;
  - no shell, and a picked file's name never reaches a command line;
  - one input and one output directory granted;
  - an isolated profile;
  - no macros;
  - time and memory bounds and kill-on-quit from the job object;
  - **its diagnostics are read whether it succeeds or not** (amended 2026-09-17,
    [ADR-0075](DECISIONS/0075-pdfa-2b-is-ghostscripts-pdfwrite-and-what-it-removes-is-reported.md)):
    Ghostscript exits 0 having removed what PDF/A cannot carry, and says so only in
    what it prints.

  **Where an artefact publishes a detached OpenPGP signature, provisioning verifies
  it** against a key pinned by its computed fingerprint, in one bootstrap-layer
  module the verifier commit writes. The SHA-256 pin says *these bytes*; the signature
  says *who built them*.
- **Network.** HTTPS only, host-locked per purpose, with an SSRF guard carrying
  a private-range blocklist and a DNS-rebinding pin — re-validated on **every**
  resolution, not just the first — for user-supplied URLs. **A form's submission
  is one** (amended 2026-10-21, ADR-0259): a button's `SubmitForm` address, read
  from the document and agreed to by the person, is POSTed through that guard
  and no other route. **The whole document may be that submission** (amended
  2026-10-23, ADR-0263): staged as Save would write it and posted from a file
  a part at a time, so `main` holds one part and never the document.

  **One exception, and only one: an RFC 3161 timestamp request may be plain
  HTTP**, to a host in the contract's declared authority list and nowhere else
  ([ADR-0058](DECISIONS/0058-a-timestamp-authority-is-verified-not-trusted-and-its-request-may-be-plain-http.md)).
  The widely used authorities publish HTTP endpoints only, and a token does not
  need the transport for its integrity. It is verified before it is embedded:
  the authority's signature, the imprint, the nonce and the timestamping key
  usage. The request carries a hash of a signature value and nothing else. **No
  authority a person types exists.** The guard below is decided and is built with D9's
  *Open from URL* row. Even then, a typed authority would need a plain-HTTP request to a
  host nobody declared, which is ADR-0058's decision to reopen and is not built.

  **Cloud storage, 2026-09-22
  ([ADR-0091](DECISIONS/0091-cloud-storage-a-declared-provider-a-build-configured-client-and-a-working-copy.md)).**
  A cloud provider is a declared entry carrying the hosts its sign-in, its API and its
  downloads may use, and nothing reaches any other. Its OAuth client values are build
  configuration — the environment, or a packaged `oauth-clients.json` — and never source; a
  provider without them is *not configured in this build*. The sign-in is ADR-0059's loopback
  route, with Microsoft's redirect string `localhost` on a `127.0.0.1` listener. A cloud file is
  downloaded through the save pipeline into a working copy that opens as any document does,
  and *Save back* uploads it, refusing when the cloud file changed since it was opened.

  **The SSRF guard, 2026-09-13
  ([ADR-0061](DECISIONS/0061-a-url-a-person-chose-is-fetched-through-one-guard-that-pins-every-resolution.md)).**
  `packages/kernel/src/guardedFetch.ts` is the one route by which a URL a person or a
  document chose is fetched. It has four parts:

  - **Every hop is checked.** Redirects are followed by hand, at most five, and every
    hop must be `https:` with no user information in it.
  - **The pin.** Each hop connects through `node:https` with no pooled agent and a
    `lookup` that takes every address the system resolver answers. If any address is
    blocked, the whole answer is refused; otherwise the socket gets exactly the
    addresses that were checked. So the address connected to was checked in that same
    resolution, on every hop. A host written as an IP address never reaches `lookup`
    (measured under Node 24.12.0 and Electron 43.4.1's Node 24.18.1), so it is checked
    before the request is made.
  - **The blocklist.**
    - Every block IANA's IPv4 and IPv6 special-purpose registries mark *not globally
      reachable*.
    - Both multicast blocks.
    - 6to4 and Teredo, whole.
    - NAT64's `64:ff9b::/96` and IPv4-mapped addresses, judged by the IPv4 address
      they carry.
  - **The body is never held whole in `main`.** It is counted by `receivedByteMeter`
    and streamed into the save pipeline's temporary file, so the save pipeline stays
    the one writer of a destination. A body that does not begin with `%PDF-` within
    its first 1,024 bytes is refused before the rename.

  **Stated limit: the system proxy is not used.** A machine that reaches the internet
  only through a proxy cannot open a URL.
- **External applications.** `main` hands exactly two things to the operating system's
  own handlers, and each is `entry.ts`' and refuses everything else: `openInBrowser`, an
  `https:` URL for a sign-in; and `openExternalEditor`, a path ending `.pdf` that
  `document.extract` has just written for *Edit page in external app*
  ([ADR-0062](DECISIONS/0062-a-page-edited-in-another-application-leaves-as-a-named-file-and-returns-by-the-one-open-route.md)).

  The edited file is **watched and never trusted**:

  - `main` watches its directory, filtered to its name — measured on Windows to survive
    every common save pattern;
  - an event only schedules a look, and an edit is a changed SHA-256 digest after a quiet
    second;
  - the renderer learns of it through `document.awaitExternalEdit`, a wait bounded at 30
    seconds on the one bridge function, never a push;
  - it comes back only when the person says so, through the one open route as a visible
    tab and the existing `replacePage` — refused, by the bus's version check on the
    `replacePage` it sends, if the document changed since the page left;
  - the file is the person's and is never deleted.

- **Distribution is the Microsoft Store, and only the Store.** The website
  carries information and its download button links to the Store listing. **No
  direct download exists**, so no installer flavour, no signing certificate in
  use, and no self-update path.

  The two-flavour design is **kept as a seam and not deleted**. The flavour
  switch stays, `WebUpdateProvider` is **registered with no implementation
  behind it** — in `UPDATE_PROVIDERS`, the update-provider registry, built
  2026-09-26 with the Store check it carries
  ([ADR-0110](DECISIONS/0110-the-update-check-is-built-dormant-and-reads-numbers-only.md);
  until then this read *"to be registered"*, and before the stage audit of
  1e1bfad..e24eca0e *"stays registered"*, a sentence ahead of the code) — and
  the signing certificate stays as an **empty build config
  value**. A signed direct download may be added later, and when it is it must
  be a configuration change rather than an architecture change. That is the
  reason the seam exists — it is not dead code, and removing it converts a
  future config change back into an amendment.

- **Updates come from Windows, not from us.** The Store updates its apps in the
  background by default, staging the package and applying it on close. **The
  application must never attempt to install its own package, and must never
  override a user who has disabled automatic updates.**

  `StoreUpdateProvider` adds only what the Store does not:

  1. **A version check against a static JSON manifest we host** — current
     version, minimum supported version, and a `security` boolean. A plain
     HTTPS GET of a static file that **sends nothing**: no machine identifier,
     no install ID, no usage data, no query parameters. This is the
     application's only call to our own server, and its audience will read the
     network tab.
  2. **An in-app indicator** when a newer version exists, with a button opening
     the Store listing through the Store protocol link. A `security` release
     shows a notice requiring acknowledgement.
  3. **A settings entry to disable the check**, describing exactly what it sends
     and what it fetches. Default on.

  **All three are built (2026-09-26,
  [ADR-0110](DECISIONS/0110-the-update-check-is-built-dormant-and-reads-numbers-only.md))
  and LIVE since 2026-11-17**, by the owner's decision of that day, which reverses
  the dormancy of 2026-10-14 (ADR-0110's notes): the contract's `UPDATE_MANIFEST` is
  `{ state: 'live', url: 'https://monsterapdf.com/updates/v1/store.json' }`. Were it
  dormant again, the check would call nothing and the settings entry would not be
  registered — a switch for a check that cannot run would be display-only. The
  state is that one value.

  The `security` flag is the join between the advisory tracker and the user: the
  tracker decides how fast a fix can ship, this decides how fast it arrives.
  ([ADR-0018](DECISIONS/0018-distribution-is-the-microsoft-store.md))

---

## 9. Invariants

A regression against any of these is a defect **regardless of what the tests
say**.

1. Renderer sandbox on; preload uses only `contextBridge`, `ipcRenderer` and `webUtils`.
2. The renderer never holds a filesystem path or document bytes it can mutate.
3. All coordinate conversion goes through `PageTransform`; a bare y-flip is banned.
4. One writer per concern (§3); PDF.js is never a source of truth.
5. A save never rewrites annotations the app did not author.
6. Page reordering rewrites the page tree in place.
7. Every replaced PDF.js proxy is destroyed.
8. PDFium never runs in the main process.
9. **Every artefact this project fetches obeys these four guarantees, and this
   document is the writer of record for them.**

   1. **HTTPS only.**
   2. **Host-locked, re-checked on every redirect hop** rather than only on the
      first request. A release download redirects to a signed asset host, so a
      first-hop-only check leaves the hop that delivers the bytes unchecked. An
      entry may be `*.example.com`, which admits that domain and any subdomain
      of it and nothing else — needed because HuggingFace answers an LFS URL
      with a redirect to a **regional** host, so an exact list works on the
      machine it was written on and refuses everywhere else. It is still a
      compile-time constant and the choice of host still belongs to the vendor's
      DNS; what it gives up is that the whole subdomain space is reachable.
   3. **Size-bounded by counting received bytes, never by trusting
      `Content-Length`** — a header is a claim by the sender, not a limit.
   4. **SHA-256 verified in quarantine before any parser touches the bytes.**
      The download streams into a file nothing interprets, and only a matching
      digest moves it to its destination. A mismatch is **never retried**:
      retrying one is downloading until the hash matches, on the single check
      that stands between a pin and whatever the host served.

   This read *"downloaded executables are hash-verified before any parser
   touches them"* until 2026-09-11, which is one of the four and narrower than
   the code on two axes — the subject is every fetched artefact rather than
   executables, and the digest is the last of four checks rather than the only
   one.

   **Two derived forms, because there are two layers and neither can import the
   other.** `scripts/lib/fetchVerified.mjs` serves the bootstrap layer, which by
   §1.1 runs before dependencies exist; `packages/kernel/src/verifiedDownload.ts`
   serves the shipped application, which fetches at a user's request long after
   every build. This is invariant 27's situation and takes its rule: **copy only
   where the reader cannot reach the source, and a copy that exists must be
   proven equal.** `proof:verifieddownload` drives both through one table of
   cases — equal in what each **refuses**, never compared as text, since two
   implementations in two languages agree textually only by accident.

   What is pinned is the four guarantees and nothing else: retry policy,
   backoff, quarantine naming and error text are each form's own, so a
   difference outside the four is a difference nothing reports
   ([ADR-0053](DECISIONS/0053-the-download-rule-is-law-and-two-layers-enforce-it.md)).
10. Async results check their document is still open before committing.
11. Cross-process payload size never scales with document size per operation.
12. Secrets: OS keychain or refused; never plaintext, never exported, never logged.
13. Every fix ships a proof with a control case, and CI runs all proofs.
14. Main's history is append-only: no force-push, no rewriting published commits.
15. No secrets, no binaries and no real-world personal-data fixtures ever enter
    the repository. The pre-commit hook and CI secret scan enforce this; their
    absence is itself a defect.
16. No raw colors or magic pixel values in components — design tokens only. No
    emoji as UI icons, anywhere.
17. Memory is budgeted **per process**, each budget argued from what that
    process is for — never from the measurement it is meant to constrain. A
    budget set only from the measurement it constrains can never fail. The
    two-term cost model and the admission gate an earlier revision of this
    invariant carried are **withdrawn**: they were fitted to WASM, which
    materialises objects eagerly because it cannot page from disk, and MuPDF is
    no longer reached that way
    ([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md)).

    Three budgets, by name and by argument. **`main`** holds canonical bytes and
    never parses, so exceeding its budget means parsing crept back in — **and it
    never holds a document's extracted text either, transiently or otherwise**
    ([ADR-0035](DECISIONS/0035-extracted-text-is-never-resident-in-main.md)).
    That text is a third thing, neither canonical bytes nor a parse `main`
    performs, so this sentence did not reach it: measured 2026-09-02, a
    text-heavy document's extracted text is **3.59× the file size**, which is
    more than twice `main`'s whole declared multiple on the text alone, before
    the canonical bytes it already holds. Text is read a page at a time,
    searched and dropped, so what is resident is bounded by the largest page. The
    **`mupdf-host`** budget is a *containment* limit: a breach means
    kill-and-restart, never a raised number. The **`renderer`** budget is
    **provisional and two-term** — a file-size-proportional term plus an
    absolute bitmap-cache cap — and a number invented for either now would be
    the mistake ADR-0007 records.

    **The two terms' preconditions are no longer the same, read 2026-09-03.**
    This clause said neither was assertable *"until a renderer exists to
    measure"*, and one now does: it opens documents, draws pages and holds two
    parsers when a reader compares. So the **proportional** term's stated
    blocker has expired, and what it now waits on is an instrument —
    `perf:gate` measures roles by spawning them, and no role composes a
    renderer. The **cap** term's blocker has not expired and is a different
    thing: there is no bitmap cache to cap. A page slot drops its canvas when
    it leaves the scroller's margin, and only the ACTIVE document's view is
    mounted, so nothing retains a bitmap for a page or a document that is not on
    screen. Compare holds two live views and both are being looked at, which is
    two documents' worth of draw rather than a cache.

    Stated here rather than left as one sentence covering both, because a
    precondition that has expired for half a claim is how a claim goes on
    reading as blocked.

    **THE SECOND RENDERER WAS READ AGAINST BOTH TERMS, 2026-09-10, and moves
    neither.** §6.1's setting makes the renderer decode a **PNG per draw**, which
    is the shape that would break the cap term's blocker if anything retained
    one. Nothing does: `document.renderPage` answers bytes, `App.tsx` hands them
    straight to `createImageBitmap`, `renderPage.ts` draws the result at 0,0 and
    calls `drawn.close()` on the next line, and neither the bytes nor the bitmap
    is stored anywhere. So *there is no bitmap cache to cap* is still true, and
    the proportional term still waits on the same instrument.
    
    What the second renderer does add is a **transient peak per draw** — the PNG
    and its decoded bitmap alive at the same moment — and a peak is what a
    budget measures, so it is stated rather than dismissed. It is bounded by the
    channel rather than by a convention: `MAX_RASTER_BYTES` 32 MB plus
    `MAX_RASTER_PIXELS` 16,777,216 × 4 bytes, so **99 MB at the bound**, for one
    page at a time. Measured on a real A4 page at 200 dpi it is 1.63 MB of PNG
    and 15.5 MB decoded, ≈ 17 MB.
    
    **And it leaves the owed instrument a requirement**: whatever eventually
    composes a renderer for `perf:gate` must draw with the second rasteriser
    **on**, or it will measure the path that does not decode anything and report
    a number about the other engine.

    **The multiple is of the document's cost, not of the process's footprint.**
    It is measured as peak RSS *above that process's own fixed baseline* — the
    runtime, the loaded engine, the process itself — because those do not scale
    with the document and the ratio exists to detect what does. Including a fixed
    cost makes the multiple a function of document size rather than of behaviour:
    a small document reports a large multiple however correctly the process is
    behaving, and a large one hides a regression inside the rounding. Measured,
    `main` holding exactly one copy of a 25 MB document breaches its budget on
    the runtime's own footprint alone. Each role's baseline is measured, never
    assumed, by running that same role against a trivially small document.

    **The absolute cap is not baseline-adjusted.** It bounds the whole process,
    because the machine pays for the baseline too, and containment is about what
    the machine has to survive.

    **The baseline is itself budgeted**, and that third term is not bookkeeping:
    without it a baseline regression is invisible to the other two. Because the
    multiple is taken *above* the baseline, anything that inflates the fixed cost
    inflates the subtrahend as well — an engine that begins preloading fonts, a
    cache warmed at startup — so the ratio holds steady while the process grows
    by hundreds of megabytes, and the absolute cap does not object until it is
    gigabytes late. Each baseline is argued the same way as the budgets it sits
    beside: `main` runs the language runtime and the foreign-function binding it
    needs to create a contained engine host — `kernel32.dll`, `advapi32.dll` and
    `userenv.dll`, and nothing else. Its fixed cost should be within a small factor of a bare
    interpreter plus that binding, and anything more means it is loading
    something it has no business loading. **Printing binds `gdi32.dll` and
    `comdlg32.dll` when a person prints**, and **sharing binds `combase.dll` when a
    person emails a document or shares a crash report**, neither before, so they are among what
    `main` may load and not part of its baseline
    ([ADR-0074](DECISIONS/0074-printing-is-mupdfs-raster-through-the-system-print-dialog-and-gdi.md),
    [ADR-0080](DECISIONS/0080-emailing-a-document-is-the-windows-share-sheet-from-main.md),
    [ADR-0109](DECISIONS/0109-a-crash-report-is-written-here-and-sent-only-by-the-person.md);
    `userenv.dll` was missing from this list from the day it was written). `mupdf-host` carries the same binding
    **and** the statically linked engine, so its fixed cost is larger by the
    engine's own footprint — but the engine's fixed cost is meant to be a
    fraction of the runtime's, not a multiple of it.

    > **THE SECOND AMENDMENT LANDED 2026-10-01: `mupdf-host`'s baseline is
    > derived, 100 MB**
    > ([ADR-0025](DECISIONS/0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md),
    > addition of 2026-10-01). It must sit above the honest fixed cost and below
    > that cost plus the smallest thing it exists to catch. On the native engine
    > CI's real host reads **78.43–81.51 MB** over 17 runs (the shim job's
    > annotations, 2026-09-30 → 10-01), and the regression it must catch is the
    > WASM engine coming back: **+23.8–24.0 MB** measured here, and CI's own last
    > two WASM runs read **109.07–109.67 MB**. The window is 81.51 → 102.2 MB.
    > The ratio the last sentence above asserts stays falsified — the engine's
    > fixed cost is not a fraction of the runtime's — and is left standing as the
    > argument for why the host costs more than `main`, not as a measurement.

    **A baseline budget has an UPPER bound as well as a lower one, and the upper
    bound is what makes it a detector** ([ADR-0025](DECISIONS/0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md),
    2026-08-26). It must sit above the honest measured fixed cost of every role
    it governs — or it fails on correct code — and **below that cost plus the
    smallest thing it exists to catch**, or it cannot fail for the reason it was
    written. `main`'s previous value satisfied the argument above and not the
    ceiling: it was set by that argument alone, with no measurement recorded, and
    landed within a megabyte of a bare interpreter *plus the whole kernel barrel*
    — so a native library inside `main`'s fixed cost passed the budget on the CI
    runner and was found only because a control is variance-sensitive. Each
    baseline therefore carries its derivation — what was run, when, and what it
    read — in the ADR rather than in an argument alone. `mupdf-host` **no longer carries a
    multiple at all**, and that is a decision rather than an omission
    ([ADR-0033](DECISIONS/0033-a-ratio-budget-governs-a-process-that-holds-bytes.md),
    2026-09-01). Its `6x` was exceeded by the real host on both content shapes
    where the model `perf:gate` asserts against cleared them, and the two
    breaches **disagreed about which document was expensive**: 6.26x cost
    1.34 GB and 7.83x cost 284 MB. A ratio against file size states something
    about a process that HOLDS bytes — which is why `main`'s stands and is
    argued from *"main holds canonical bytes and never parses"* — and the host
    parses, where cost tracks content shape. The absolute is enforced by the job
    object and read back off it (invariant 25(b)); the multiple had no mechanism
    and could not have one, since a job object has never heard of the file the
    document came from.

    **What that gives up is stated in the ADR rather than left to be
    discovered:** the multiple was the only term keyed to input size, so a small
    hostile document producing a large parse now clears every term. That is
    consistent with this budget being a containment limit rather than a
    detector, and it is why a term keyed on something a parser's cost actually
    tracks is recorded there as open.

    > **Memory budgets:** `main = 1.5x, 1.5 GB, base 80 MB` ·
    > `mupdf-host = 3 GB, base 100 MB` · `renderer = provisional`
    >
    > That line is machine-read, and it is the **only** place this section
    > states these numbers — the prose above names each budget and argues it,
    > and deliberately does not repeat a value.
    > `scripts/lib/memoryBudgets.mjs` parses it, and the performance assertion
    > takes its limits from there rather than from a constant. A constant is how
    > a withdrawn number returns: prose repeating one is caught by the
    > withdrawn-phrase check, and code enforcing one is not, because a constant
    > reads `650 * 1024 * 1024` rather than `~650 MB`.
    >
    > The parse has no default and no fallback. A missing or malformed line
    > fails the build; it never yields a value, because a fallback limit is
    > indistinguishable from a measured one at the moment it matters.
    ([ADR-0007](DECISIONS/0007-memory-budgets-and-the-document-size-ceiling.md),
    [ADR-0012](DECISIONS/0012-memory-budgets-are-machine-read-from-the-invariant.md))

    **The whole application at four points, the release's budgets (set 2026-10-19).** Each is the reading of
    `scripts/research/memoryWalk.mjs` on 2026-10-18 (the gate's third run,
    `_review/walks/memory/2026-10-18T20-48-16/report.json`): every process of the application summed, each the lowest
    of five settled samples two seconds apart, on this project's Windows laptop. The budget is that reading and 10%,
    the margin the closed point is held to against the start; a walk that reads a point past its budget is a finding
    to explain before a release ships. These are not the per-process limits above, which the line machine-reads.

    | point | read | budget | of which, read |
    |---|---|---|---|
    | M1, the start screen, no document | 353 MB | 388 MB | main 149, renderer 108, GPU 68 |
    | M2, seven documents open, idle on one | 746 MB | 821 MB | main 158, renderer 297, GPU 147, MuPDF host 119 |
    | M3, after one Edit text change | 971 MB | 1,068 MB | main 194, renderer 216, GPU 101, MuPDF host 132, PDFium host 85 |
    | M5, every document closed, idle a minute | 363 MB | 388 MB, M1's | main 155, renderer 80 (a new process), GPU 101 |
18. **A failed save never loses work.** The command log lives in main and
    survives a host crash, so a save failure is answered by killing the host,
    restarting, reopening from the last-saved bytes, replaying the log, and
    telling the user what failed — never by a dialog whose only option discards
    their edits. The original file is intact until the atomic rename. Proven
    with a control case that shows the same scenario losing work without the
    guard.

    **(i) Where the engine is permanently refused, that sequence is unavailable
    and this invariant still binds.** [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
    Decision 9a poisons a document at two engine failures **its own calls
    caused** (corrected 2026-10-03: a host's ending counts against the document
    whose call the host was running, and only that one) and gives it **no
    reopen**, so *restart and reopen* has no attempt left to make. What
    the invariant requires of a poisoned document is a **property**, not that
    sequence: its command log is retained, the last-saved bytes on disk are
    untouched, it is refused engine work rather than closed under the user, and
    the user is told which document and why. Close-and-reopen is the route back
    and it is the **user's** to take — an application that took it for them
    would be choosing which of two documents' edits to keep.

    **(ii) The mechanism is FORWARD REPLAY BY RE-APPLIED INTENT, chosen
    2026-09-04 once both of this clause's triggers had fired**
    ([ADR-0037](DECISIONS/0037-checkpoint-restore-and-the-replay-that-is-not-needed.md)).
    A document whose engine session is gone — a dead host, or a poisoned
    document the user reopens — is brought back by opening a session on the
    canonical image and re-applying each applied log entry's command, in order.
    Most commands declare `replay: 'reapply-intent'` and are re-run from their
    entry; the other three modes are §3a's, and `CommandBus.redo` and
    `replayPastImage` read the declared one: `reapply-held-intent` re-runs the
    command the bus holds beside the entry (ADR-0171, the protect, whose intent
    is a password), `stored-effect` re-applies the value the entry stored
    (ADR-0051, OCR), and `stored-result` installs the image the entry kept and
    re-runs nothing (ADR-0162, signing). This sentence said until 2026-10-05
    that every command was `reapply-intent` and that `redo` made any other
    declaration a compile error; that guard was replaced when `ocrPage` declared
    `stored-effect` (ADR-0051). Where the applied prefix contains a terminal entry, its
    checkpoint is a **starting point that shortens the replay** and is never
    required for correctness: *terminal* means prior state could not be
    recorded, not that the command is irreproducible.

    **The triggers were `CheckpointRestoreNotBuiltError` being deleted and
    `document.close` being declared, and both have fired.** The first is
    ADR-0037's own feature commit. The second fired on **2026-09-03**, one
    commit earlier, and nobody noticed — `packages/contract/src/channels.ts`
    declares `document.close` at `:545`, while this clause went on saying the
    table held ten channels and no close. A trigger whose only mechanism is a
    sentence in a document fires into that document; the reader it was waiting
    for was the author editing the channel table, and an event-keyed claim
    belongs on a `docs/FEATURES.md` row where something reads it.

    **The base and the schedule are chosen too** (amended 2026-09-27,
    [ADR-0115](DECISIONS/0115-a-rebuilt-session-replays-what-the-image-does-not-hold.md)).
    The canonical image is a session's starting point after a host death, and
    since [ADR-0084](DECISIONS/0084-a-command-the-view-model-cannot-express-refreshes-the-image.md)
    it holds only what `'image'` operations put there. **The command log records
    how many of its applied entries the image includes**, set whenever an
    operation replaced the image and moved by a retention trim with the rest of
    the log's positions; and it can never be ahead of the cursor, because an
    undo that steps below it refreshes the image, and a trim never sheds an
    entry the image lacks. **The replay runs inside the document's lane
    as the rebuild's second half**, before the lane takes its next entry,
    re-applying each applied entry past the base through its own writer, and
    moves no version. **A replay that fails is clause (i)**: the log kept, the
    file untouched, the document refused rather than closed, and the person told.

    **Until 2026-09-27 the exposure was live**, and wider than this clause said:
    a host death dropped every `'view-model'` and `'nothing-drawn'` command since
    the image's last refresh — a rotation, and document protection — while the
    log still listed it as applied, with nothing said. `onEngineHostEnded`
    rebuilt a dead host's sessions in each surviving document's lane
    ([ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)
    Decision 9c) and nothing replayed the log onto them. Clause (i) is
    unaffected — it is a property of a *poisoned* document and binds whatever
    the route.

    One candidate is already excluded rather than merely unchosen: resurrecting
    the poisoned session is not available, because
    [ADR-0009](DECISIONS/0009-document-identity-and-the-command-log.md) §7
    removed resurrection **by construction** and not by rule.
    ([ADR-0007](DECISIONS/0007-memory-budgets-and-the-document-size-ceiling.md),
    [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9a)
19. A save whose purpose is **removal** — redaction, sanitize, flatten,
    encryption change, metadata scrub, password removal — is never incremental,
    and its output carries zero prior revisions. An incremental save appends and
    leaves earlier revisions readable by walking the xref chain backwards, so a
    redaction saved incrementally is recoverable. This is a property of the file
    format, not of any engine.
    ([ADR-0008](DECISIONS/0008-save-mode-is-determined-by-purpose.md))
20. **No native engine code runs in the main process** — generalising invariant
    8 from PDFium to MuPDF, which is now reached through a native shared library
    rather than WASM. A native fault is uncatchable wherever it happens, so both
    engines live in **engine hosts** — processes this application creates, not
    Electron utility processes (§2,
    [ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)).
    Every `fz_try`/`fz_catch` pair stays
    inside one exported shim function and what crosses the ABI is an error code,
    because a `longjmp` unwinding through koffi's frames is undefined behaviour.
    ([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md))
21. **MuPDF caches a page's object graph for the document's lifetime.** This is
    settled and closed: a cache, not a leak — a second pass allocates nothing,
    purging is counterproductive, every byte returns on close, and no engine
    change avoids it. The viewer never pays it, because scroll layout reads page
    geometry from the dictionary (10 MB where a full page walk costs 370 MB) and
    only visible pages are loaded. Whole-document walks are explicit operations,
    not a viewing path.
    ([ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md))
22. **An engine handle is a cache, never the truth.** Everything on it derives
    from canonical bytes plus the command log, so it may be dropped and rebuilt
    at any point *between* commands, and rebuilding returns memory to the
    open-cost floor. The condition this places on every command: **no mutation
    may exist only on the handle** — either as intent that can be re-executed or,
    where re-execution would produce different bytes, as a recorded effect that
    can be re-applied (§4). Handle lifetime is therefore not document lifetime.
    §2 states no recycling schedule, because the host containment budget already
    decides when under pressure; it does require that recycling be callable at a
    deliberately chosen moment too, since pressure arrives mid-scroll and the
    rebuild costs re-reading the current page.
23. **The shim names the engine entry point it wants; it never hands a path to a
    format dispatcher.** Wanting a PDF means calling the PDF constructor. It
    never means passing a filename to a chooser and letting the extension decide
    which code runs. This extends invariant 2 — a path never reaches a position
    where it can drive behaviour — across the native boundary, the one place it
    had not been stated.

    The mechanism it closes is real and live in the shipped binary:
    `fz_new_document_writer` selects a writer from a **file extension**, so a
    path ending `.ocr` starts Tesseract, and through it Leptonica, with no caller
    naming a single OCR symbol. `FZ_ENABLE_OCR_OUTPUT` defaults to 1 and the
    `Release|x64` configuration defines `HAVE_TESSERACT` and `HAVE_LEPTONICA`, so
    the dispatch is compiled in, not hypothetical.

    Nothing reaches it today — measured forward from all 24 exports, not
    inferred. That is precisely the reason for an invariant rather than a note: a
    fact that is *currently* true has to be re-established at every engine
    release, by whoever next writes an export, and it expires on someone
    remembering. The banned set is derived from MuPDF's own `is_extension`, so a
    writer added upstream joins it with no list to edit.
    ([ADR-0015](DECISIONS/0015-a-filename-may-not-select-a-native-library.md))
24. **Opening a document runs none of its content.** No embedded JavaScript
    executes, no automatic action runs, no external reference is fetched, and no
    embedded file reaches disk — until the user asks for it, explicitly, for that
    item.

    **A link is asked for by a click on it** (amended 2026-10-05,
    [ADR-0167](DECISIONS/0167-a-link-is-shown-on-its-page-and-followed-when-a-person-asks.md)):
    a page link goes to its page; a web address is named in a dialog first, and
    `main` opens it, reading the address from the document by the link's place
    on its page and opening `https:`, `http:` and `mailto:` only. The renderer
    never names a URL to `main`.

    **A button's action is asked for by a press on it** (amended 2026-10-21,
    [ADR-0259](DECISIONS/0259-a-push-button-runs-an-ordered-list-of-standard-actions-each-by-the-route-that-owns-it.md)),
    on the trigger its author chose. Each standard action runs by the route that
    already owns it, and every one that leaves the machine or opens something —
    a web address, a submission, another file — is named in a question first.
    What crosses names the button and the step, never an address or a path, and
    the kernel or `main` reads the action again from the document. A script, a
    `Launch` and any action this build does not write are kept and never run.

    A PDF is a program as well as a page, and the process that parses it is
    parsing the single most attacker-controlled thing this application touches.

    **Measured 2026-08-31: no JavaScript interpreter is linked into the shipped
    shim.** This paragraph previously stated the opposite — that MuJS is linked
    and present in the process — and that was the invariant's stated rationale.
    MuJS's own registration strings (`Array.prototype.forEach` and its siblings,
    which exist in `thirdparty/mujs/jsarray.c` and cannot come from MuPDF's C)
    are absent from `monstera_mupdf.dll`, while MuPDF library strings are
    present; the same scan finds all three in a harness that calls
    `pdf_enable_js`. The mechanism is ordinary static linking: `pdf_enable_js`
    is referenced by exactly one file in all of MuPDF, `source/tools/murun.c`,
    and the shim references nothing in `pdf-js.c`, so the linker never pulls
    that object — or MuJS behind it — out of `libmupdf.lib`.

    **That is a property of the call graph, not of the build, and the
    distinction is the whole of what is owed here.** One call to
    `pdf_enable_js` anywhere in the shim brings the interpreter back, in a
    commit whose diff is one line. `FZ_ENABLE_JS=0` would make its absence
    structural; it is deliberately not set, because stages 3 and 4 anticipate
    JavaScript-bearing widgets and compiling the interpreter out forecloses
    that. So the containment rests on nothing calling it — which is the shape of
    claim this project has twice found resting on a guard that did not exist,
    once for `pdf_subset_fonts` and once for the EPUB handler the `"not a PDF"`
    check was refusing only *after* it had parsed the file. `proof:activecontent`
    is what turns it from a claim into a measurement, and it fails the day the
    interpreter arrives.

    `/OpenAction` is contained by a different fact, and a stronger one: MuPDF
    1.28.0 does not implement it. The key appears nowhere in `source/`, and its
    name table carries `AA` but not `OpenAction`, so there is no dispatch to
    contain. That is pinned by the same proof, because a version bump can change
    it.

    Pinned now because the open path is small now. Stages 3 and 4 add
    annotations, form actions and JavaScript-bearing widgets, and each arrives
    with a plausible reason to run something on open.
    ([Threat model §4.2](security/THREAT-MODEL.md))
25. **An engine host contains a compromise, not only a crash.** Every process
    that parses a document runs at the lowest workable integrity level, under a
    job object bounding memory and process creation, **with no network access**,
    and reaches no filesystem path it was not handed.

    Invariant 20 put native engine code **out of main** so a native fault
    could not take the application down. That contains a *crash*. A
    memory-safety bug that reaches code execution currently inherits everything
    the process has, and MuPDF's advisory history is memory-safety bugs.

    This was written as policy before mechanism — deliberately, because it is a
    property of processes that did not exist, and fitting it underneath them
    afterwards is the retrofit this project exists to avoid. The trigger was
    declared in `docs/security/engine-advisories.json`: the day shipped code
    referenced `utilityProcess`, the verdict expired and named this invariant.
    **That trigger catches "a host was written"; it cannot check "and it was
    contained"** — the runtime assertion that does is a scheduled row in
    `docs/FEATURES.md`, not an intention.

    **Corrected 2026-08-30 — the hosts exist, and the trigger this paragraph
    names can never fire.** `composition.ts` creates one and takes §5's verdict
    before binding a writer. And ADR-0022 chose `CreateProcessW` *because*
    `utilityProcess.fork` cannot create an AppContainer, so shipped code will
    never reference that symbol: a verdict keyed on it reads as armed and is
    watching for something this design has ruled out. The sentence is kept as
    the record of what was believed; what binds is the FEATURES row, whose event
    is a verdict taken against a **real** engine host rather than a spike.
    ([Threat model §4.4](security/THREAT-MODEL.md))

    **Amended 2026-08-22 — every property now has a mechanism, and two of them
    decide the process type**
    ([ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)).
    Measured on a host with the engine actually in it: (a) and (b) are obtained
    on an Electron utility process, read by main against the child's token and
    from behaviour beside a control with no job. **(c) and (d) are not, and no
    Node-level mechanism will ever supply them** — the permission model is
    enforced inside Node's own filesystem bindings, so a `CreateFileW` walks past
    it, which is the general rule this invariant now carries: *only
    kernel-enforced mechanisms contain native code.* Of any proposed containment
    mechanism, **ask who enforces it before asking what it denies.**

    Both remaining properties are supplied by an AppContainer, which
    `utilityProcess.fork` cannot create. So the containment is a property of the
    **creation route**, and the paragraph above is the reason it is settled now
    rather than deferred: deferring (c) and (d) would defer the route, and the
    route is what everything else is built on. The hosts are processes this
    application creates (§2).

    **Amended 2026-09-30 — IN A STORE INSTALL THE HOST STARTED AND WAS NOT
    CONTAINED, which is the opposite failure of the one written here on
    2026-09-09, until route D (Decision 17, below)** ([ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md)'s
    corrections of 2026-09-09 and 2026-09-30, and Decision 16). An AppContainer's
    access check grants on the token's own package SID, `ALL APPLICATION
    PACKAGES`, or a capability the token holds, and MSIX grants its install root
    to none of the first two (an elevated read, three packages). What decides
    the third is **where `main` runs**, measured in the installed 0.1.1.0 by
    `packagedHostToken.mjs`: with a package identity, the moniker this
    application mints becomes a **child** container of the package and the
    host's token carries the package's own capability SID. That one SID opens
    the install root *and* the package's data folder — settings, secrets, every
    host's session directory — so the host starts and reads what it was not
    handed, and the startup check refuses it (the owner's install: every
    document refused, *containment-absent*). Without a package identity the
    token carries nothing and is refused the install root, which is P1's
    failure. A deny ACE naming either SID does not take the reach back.

    Nothing above is withdrawn: (c) and (d) are still supplied by an
    AppContainer and by nothing else, and the creation route is still the
    reason. What is added is the half a reader could not get from here — **a
    containment mechanism is shipped only when it is measured where it ships**:
    the 2026-09-09 form of this paragraph was reasoned from development
    readings and was wrong in the direction that matters. Which route gives the
    host the install root without the package's data was Decision 16's question,
    and Decision 17 answered it on 2026-09-30 — route D, built in
    `apps/desktop/src/packageDataLock.ts`: the host stays the package's child
    container and `main` takes the package's permission off the app's data with
    a protected DACL, measured in the installed package's identity (this
    sentence read *"open"* until 2026-10-15). Development is blind to it by construction: a checkout has no package
    identity, so its hosts are never child containers.

    **The trigger in `docs/security/engine-advisories.json` is therefore aimed at
    a symbol shipped code will no longer name.** Re-pointing it at the creation
    route is owed before the host lands; until then it is a check that can no
    longer see its subject, which is the reassuring answer arriving for the wrong
    reason.

26. **Plain Node never loads Electron; it spawns the pinned binary by name.**
    No file that `node` starts — everything under `scripts/`, the launcher
    included — may reach the `electron` specifier by any route: static import,
    `export … from`, `import()`, `require()`, or `require.resolve`.
    `apps/desktop/src/` is out of scope and is not an exception: it runs *inside*
    the Electron runtime, where the specifier is the API surface.

    **Corrected 2026-08-21 — that last sentence is true of the app and false of
    its tests.** A module under `apps/desktop/src/` that a `.test.ts` imports is
    executed by vitest in **plain Node**, where the specifier is the download
    trigger and not an API surface. Measured: `shellFailure.ts` wrote
    `import { type App } from 'electron'`, which TypeScript emits as
    `import {} from 'electron'` — a side-effect import that survives because the
    braces keep the specifier — and `node_modules/electron/dist` appeared at the
    minute its unit test first ran.

    Two consequences, both stated because neither is obvious from the rule
    above. **`import type { … }` is required, not preferred**, for Electron
    types in any module a test can reach; it is erased entirely and leaves
    nothing to execute. And **neither enforcer covers this route** — ESLint's
    boundary exempts `desktop`, the runtime scan's root stops at `scripts/` —
    so the thing that catches it is `proof:electronimports` asserting that
    `node_modules/electron/dist` does not exist, which is only meaningful when
    it runs *after* the test suite. CI ran it 90 lines earlier and would have
    passed.

    **Third case, 2026-08-22 — the engine host, which runs the Electron binary
    in NODE MODE**
    ([ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md)). The
    host is started as `process.execPath` with `ELECTRON_RUN_AS_NODE=1`, so the
    process *is* Node and the specifier is the download trigger again — the same
    hazard as the test case, reached a third way.

    Three occurrences is enough to name the axis rather than add a clause:
    **`apps/desktop/src/` is exempted as a proxy for a runtime property, and the
    proxy is what keeps failing.** `eslint.config.js` already says so where the
    plain-Node block is defined — *"may import Electron" is a property of code
    that RUNS INSIDE Electron, and package membership is only a proxy for that.*

    **Fourth case, 2026-08-25 — a worker thread, where the import SUCCEEDS**
    ([ADR-0024](DECISIONS/0024-execution-mode-is-a-placement-axis.md)). Measured
    by `proof:workermode` under the pinned binary: a `worker_threads` Worker
    inside Electron's main process has `process.versions.electron` **set** and
    `process.type` **undefined**, and `import('electron')` there yields a module
    carrying **no `app`** — while main's control in the same run carries one.

    This is the quietest of the four. The others broke at the import; this one
    succeeds and fails later at the first property access, where nothing points
    back at it. The runtime is the Electron binary while the APIs are absent,
    which is the pair a directory-shaped proxy cannot express.

    **So the axis is now stated rather than applied per occurrence, and where
    Node-mode code GOES is part of the map** (§2): outside `apps/desktop/`, and
    in `packages/nodemode` where its subject is not the document engine.
    Harness and probe files are in scope by the same test — which mode they run
    in, not that they are harnesses.

    This case is answered by **placement, not by a fourth clause**: the host
    body lives in `packages/kernel` and **not** under `apps/desktop/src/`.
    `MAY_IMPORT_ELECTRON` is an exception list naming only `desktop`, so every
    other package fails lint on the specifier by all four routes `patternsFor`
    covers, and TypeScript project references reject it independently at compile
    time. The host cannot name Electron, so there is no rule about when it may
    (B5). The factory that *creates* the process stays in `apps/desktop/`, where
    Electron is the API surface and the code genuinely runs inside it.

    The mechanism is that the import IS the download.
    `node_modules/electron/index.js` ends with
    `module.exports = getElectronPath()`, and that function calls
    `downloadElectron()` when the binary is absent. `--ignore-scripts` moves the
    fetch from install time to first use; it does not remove it. `install.js`
    then reads `electron_use_remote_checksums`, which repoints verification at a
    remote source — so the pin recorded in `scripts/provision/electron.mjs` is
    bypassed by the act of importing. Naming the provisioned path makes
    `getElectronPath()` **unreachable**: B5, not a discouragement.

    **Two enforcers, split by node type, because one authority does not claim
    both halves.** `no-restricted-imports` owns the four static shapes and is
    registered against `scripts/`; `scriptsLoadingAtRuntime` owns the runtime
    residue. That split is measured, not assumed — in ESLint 10.8.1,
    `ImportExpression` appears nowhere in `no-restricted-imports.js` and its
    visitor object has no `CallExpression`, so `import('electron')` and
    `require('electron')` pass it. Neither enforcer is a second opinion about
    what the other says (B3a).

    **The launcher lives in `scripts/`, and that placement is load-bearing.**
    Under `apps/desktop/` it would be invisible to both enforcers at once:
    ESLint's boundary is per-package and exempts `desktop` by design, and the
    scan's root stops at `scripts/`. A `.ts` launcher there would be *permitted*;
    a `.mjs` one would match no package glob — they end `.ts,.tsx` — and no
    `scripts/` glob either, so no rule would apply to it at all. Both mechanisms
    would return the reassuring answer. Moving it is a B4 amendment, not a
    refactor.

    **Two alternatives rejected on measurement, recorded so neither returns.**
    `ELECTRON_OVERRIDE_DIST_PATH` does short-circuit both `downloadElectron`
    sites, but `index.js:31` joins it with `executablePath || 'electron'`, where
    `executablePath` comes from `path.join(__dirname, 'path.txt')` — `__dirname`
    being *the dependency's* directory, not the override's. With no `path.txt`
    it yields `<dir>/electron` and drops the `.exe` on Windows, turning a loud
    "downloading" into a confusing "file not found"; making it work means
    writing inside `node_modules/`, which `npm ci` erases. Setting it is worse
    than not setting it. And an `.npmrc` carrying `ignore-scripts=true` would
    disable this repository's own `prepare` script, silently disarming the
    secret scan and the escape-resolving-write guard — worse than the problem it
    solves.

    **Two stated limits, because a green result here means less than it looks.**
    A computed specifier — `import(name)` — cannot be read by a parse, so the
    scan reports it as a third state, *unreadable*, rather than as absent; each
    site is listed with a reason in `ACCOUNTED_COMPUTED`. And that list's
    declared count is **quantity, not identity**: a site swapped for a different
    computed load keeps the count and leaves the recorded reason describing a
    call that no longer exists. Neither is fixed by a checker; both are stated so
    the mechanism is not read as more than it is.

27. **The renderer's Content-Security-Policy is exactly this list.** One
    directive per line; the header is these lines joined with `; `.

    ```csp
    default-src 'none'
    script-src 'self'
    style-src 'self' 'sha256-xdlIrB/4WiSknZvpoFpCjfGK/lJUmYy2eZyjhAkS6Gc=' 'sha256-jCCYA3vpFOJV+i2q53qkChQ7iYHu/CA8MARujZ+f5lg=' 'sha256-kf+FbTsVu4ocGti/dUsGhX4NbwF01+EmbZmIT5W1mGI='
    img-src 'self' data: blob:
    font-src 'self'
    media-src 'self' blob:
    connect-src 'none'
    object-src 'none'
    base-uri 'none'
    form-action 'none'
    frame-ancestors 'none'
    ```

    **This document is the writer of record**, and the entire value of pinning a
    CSP is that loosening it becomes a diff in *this file* that someone has to
    justify — which only works if this file is the authority.
    `CONTENT_SECURITY_POLICY` in `apps/desktop/src/windowPolicy.ts` is the
    derived form.

    **§9.17 holds the pen for the memory budgets in the same direction, not the
    opposite one.** What differs between the two concerns is not who writes but
    whether the derived side keeps a **copy**. §9.17 states its numbers on one
    machine-read line and `scripts/lib/memoryBudgets.mjs` parses that line, so
    no copy exists and nothing can drift — which is why the check there points
    at *prose*: `check:docs` fails when the section restates a number, a second
    copy inside the section being the only way one can appear. A renderer cannot
    parse a markdown file and needs a header string, so here a copy is
    unavoidable, and `proof:rendererpolicy` exists because **a copy that exists
    must be proven equal**. `ENGINE_HOST_PROCESS_MEMORY_LIMIT_BYTES` is the
    third case and the rule reaches it too: `apps/desktop/` cannot import a
    `scripts/` module, so the number is copied and `proof:composition`
    recomputes it. Copy only where the reader cannot reach the source; prove
    every copy you make. All three are B3, one writer per concern.

    **Four links, and each one is checked** (`proof:rendererpolicy`): the block
    above equals the constant; the constant equals the header **as Chromium
    received it**, read from the response and never from the constant that set
    it; the renderer is observed *refusing* a `connect-src` fetch and an `eval`;
    and a control asserts that a policy we do not serve is not reported as
    delivered. Delivery is covered for all eleven directives. **Enforcement is
    covered for three of them** — `connect-src`, `script-src`, and since
    2026-09-14 `style-src` against a script-inserted `<style>` element — because a
    header can arrive and be ignored, and Chromium drops a directive list it cannot
    parse. The other eight are pinned and delivered rather than exercised.
    *Corrected 2026-09-14:* this read "two of them … the other nine" until the
    harness began inserting `@zag-js/splitter`'s drag-cursor style, which ADR-0005's
    resizable-panel library injects on every drag and this policy refuses.

    **Delivery was the WINDOW's, and the worker had none, until 2026-11-17.** The
    read-back reads the page's response, and every case above ran in the page; the
    PDF.js worker loaded from `file://` received no header at all, because a `file:`
    worker's scripts never passed the header hook (ADR-0296, reading 2). Since the
    renderer is served from its own scheme, a fifth link is checked: a module worker
    started from the page refuses eval and WebAssembly, with a control that it
    started and imported PDF.js's decoder from `'self'`.

    **Order is part of the pin, and Chromium does not care about it.** The
    comparison is string equality, so a reordering fails it. That is a
    legibility choice: a set comparison would let the list be shuffled with no
    diff to read. Stated here because the tempting repair for a failing
    comparison is to sort both sides, which would spend the property to silence
    the check.

    **`style-src` grants `'self'` and three hashes — amended 2026-09-14
    ([ADR-0066](DECISIONS/0066-the-splitters-drag-cursor-is-admitted-by-hash.md)).**
    The hashes are the three drag-cursor styles `@zag-js/splitter`, ADR-0005's
    resizable-panel library, injects for a horizontal splitter; a hash admits that
    exact text and nothing else, measured with a control one space longer. What
    follows is why the grant began as `'self'` alone, and it still governs every
    other inline style.

    **It read `'self'` and nothing else until 2026-09-14, and this list carried
    `'unsafe-inline'` up to the moment it was pinned.** Nothing in this
    repository needs it: the renderer document is empty. Pinning it would have
    turned an unproven grant into law by arriving early — the precise failure the
    pin exists to prevent, since after this every relaxation must be argued and
    an inherited one never would be. The asymmetry decided it: keeping an
    unneeded grant fails **silently** — an injected `<style>` simply works —
    while dropping a needed one fails **loudly**, at development time, with a
    violation naming `style-src`.

    **What can actually trip it, corrected 2026-08-21.** This paragraph first
    named Vite's dev-server HMR, which **cannot** reach this directive: the
    window loads `monstera://app/index.html` from the application's own scheme
    (a `file://` URL until 2026-11-17, ADR-0296), `lockNavigation` pins
    navigation to exactly that href, `connect-src 'none'` forbids the HMR
    socket and `script-src 'self'` forbids the dev-server origin. A
    dev-server renderer is a whole-policy question across four directives, and
    it must not be reachable by an argument about inline styles.

    The real exposure is narrower. `style-src` governs `<style>` elements and
    `style=` attributes; it does **not** intercept CSSOM writes, so React's
    `style` prop — which goes through `node.style.setProperty` — and
    `onColor()` computed at the point of use are unaffected. What can trip is a
    library that injects a `<style>` element or sets a style attribute at run
    time. **PDF.js's text and annotation layers are the first candidate**, and
    the measurement is **still owed with its trigger sharpened** rather than
    taken: `pdfjs-dist@6.2.108` became a dependency of `packages/ui` on
    2026-08-29, and the path built with it rasterises to a canvas and builds
    **no text layer and no annotation layer**. So the dependency arriving did
    not reach the exposure, and what owes the reading is now the first render
    that builds one of those layers — not the commit that added the package.

    **The policy is never split between development and production.** A
    dev-only CSP means the policy `proof:rendererpolicy` verifies is not the
    policy that ships — the exact set-versus-enforced gap the read-back exists
    to close. Prefer changing the build, or a hash, over a blanket grant
    ([ADR-0019](DECISIONS/0019-the-renderers-csp-is-pinned.md)).

    **One stated limit.** Where no Electron runtime is provisioned, the three
    runtime cases print UNVERIFIABLE and never pass — *could not look* is not
    *looked and found nothing*. The two string-level cases, including the
    agreement with this block, run everywhere.

---

## 10. Design law

The app's look is part of the codebase's public reputation. This section is as
binding as §1–§9, and B4 applies to it. `docs/UI-GUIDE.md` is its practical
companion, with do/don't examples.

### 10.1 Identity

A calm, professional Windows desktop tool. Benchmarks: professional desktop PDF editors,
Word's ribbon, modern Windows 11 apps. Dense enough for professionals, never
cramped, never playful.

Brand: Monstera green as the default accent (`#16a34a`, user-customizable),
neutral gray surfaces, both dark and light themes first-class from the first
screen. Default theme follows the OS.

**The anti-goal, named:** the app must never look AI-generated or hobbyist.
Concretely banned — emoji glyphs as icons, mismatched paddings, default browser
form styling, inconsistent icon sizes, and spinner-only loading states on
surfaces whose shape is known.

### 10.2 Tokens, and contrast as computation

One token file defines the 2/4/8 px spacing scale, the type scale (chrome
10/11/12/13 — **10 px is the floor**; content 14/16/20; one display size), radii,
elevation levels, and the semantic color roles. Light, dark and high-contrast
are token remaps under `data-*` attributes. **Components consume tokens only**;
a raw hex value or magic pixel number in a component is a lint error unless the
value is genuinely dynamic (a user-chosen annotation color).

**The surfaces' tints follow the accent** (amended 2026-09-27,
[ADR-0114](DECISIONS/0114-the-grounds-light-follows-the-accent.md)). Every tint the design draws in green is
stored once as the design's value and turned, at the point of use, by the chosen accent's OKLCH hue (and scaled by its
chroma), keeping each tint's own lightness and drawing it at a fixed share of its alpha — so the default accent draws
the design to the byte, and the tints a person can reach form a family small enough for the contrast check to sweep
whole. The ground's own opaque colours do not turn: the floors were solved against them, to the hundredth. **The ground
has no lights** (amended 2026-10-02, [ADR-0140](DECISIONS/0140-the-ground-has-no-lights.md)): no radial glow over it,
none over the page area or the start screen, and no halo round a page, in any theme. It keeps its grain, always;
high contrast has none.

**Contrast is enforced, not audited.** CI computes it from the token file
itself, so the check never needs a wholesale exemption — an exempted check is
the green-check-that-verifies-nothing Rule 0 bans.

Every role declares a **category** and, for foregrounds and boundaries, the
**set of surfaces it may sit on** ([ADR-0003](DECISIONS/0003-token-role-typing-and-declared-pairings.md)):

| Category | Obligation |
|---|---|
| `surface` | none itself; is a background others are checked against |
| `text` | 4.5:1 against its **declared** surface set — **7:1 in the high-contrast theme** (owner, 2026-09-15) |
| `boundary-control` | 3:1 against every surface it may sit on (WCAG 1.4.11) |
| `boundary-decorative` | none; **lint forbids its use as a control boundary** |
| `fill` | none itself; if it carries a foreground it is also a `surface` |
| `graphic` | 3:1 against its **declared** surface set — a chrome graphic drawn over the document, never text ([ADR-0003](DECISIONS/0003-token-role-typing-and-declared-pairings.md), corrected 2026-09-15) |
| `ground` | none; a colour the window's own background is at some point ([ADR-0106](DECISIONS/0106-a-translucent-surface-is-held-over-everything-it-can-sit-on.md)) |
| `glow` | none; a light laid over the ground, taken at its peak |
| `tint` | none; a surface's own gradient at its peak, over the surfaces it names `@on` |

**A translucent surface is held over everything it can sit on** (amended 2026-09-26,
[ADR-0106](DECISIONS/0106-a-translucent-surface-is-held-over-everything-it-can-sit-on.md)). It declares what it sits
`@over` — a surface, `ground`, or `any` (flat white and black, for anything that floats) — and every pair on it is held
to its floor against the worst colour it can present: the ground alone and under each glow, composited through each
surface beneath, with and without its tints. A translucent surface that names nothing beneath it is refused.

**The high-contrast theme holds text to 7:1, and the obligation is per theme**
(owner, 2026-09-15). Light and dark stay at 4.5:1, which is `BUILD-PROMPT.md`:998
unchanged for them. High contrast exists because a reader has told the platform
the other themes are hard to read, so the floor that answers that request is
WCAG's enhanced one rather than its minimum.

**It binds the derived half as well, and that is what the measurement says it is
for.** Measured 2026-09-16 from the token file: every declared `text` pair in
`hc` already clears 7:1 — twelve of twelve — while the colour that does not is
computed at the point of use, the primary button's label at 4.69:1 (`useOnColor`
with a 4.5 floor). A target written only into the token check would therefore
report nothing and change nothing. So the floor a text colour owes is **one
answer keyed by the theme in force**, taken by the token check and by every
`onColor` caller that carries text.

**CI checks exactly the declared pairs — no more, no fewer.** Checking every
role against every surface is over-broad: it fails pairings that never render,
and the only escapes are a hand-maintained exception list or a blanket
exemption, both of which are the banned shape. Invariant L16 is what makes the
declaration exhaustive — a foreground that is not a token cannot exist, so a
pair the check does not evaluate cannot render.

Two consequences of the typing:

- **`--accent` is `fill`.** It never carries text or an indicator.
- **Borders are two roles, not one.** `--border-control` (inputs, the find and
  page fields, the command search, the layout switcher, secondary buttons,
  checkboxes, radios, select triggers, the zoom slider track) is held to 3:1.
  `--border` and `--border-soft` are decorative region dividers and separators
  and are exempt — holding a hairline panel divider to 3:1 would turn a calm
  dense tool into a wireframe. The values of `--border-control` are **solved**
  by `onColor(--border, all chrome surfaces, 3.0)`, not chosen by eye.
- **`--accent-soft` is a state surface** whose only permitted foreground is the
  derived chrome accent text. `--muted` and `--faint` do not declare it, so that
  pair is not checked — because it is not permitted to render, not because it
  was excused.

**The root rule — one function, not stored companions.** The token file declares
exactly **one brand accent per theme**, and every color that must clear a
contrast threshold is computed at the point of use:

```
onColor(brand, background, minRatio)
  → the nearest color to `brand` that clears `minRatio` on `background`
```

Every companion role is a derived output of that function against the element's
**real** background:

- accent text on chrome — `onColor(accent, chrome surfaces ∪ soft composites, the text
  floor for the theme in force: 4.5, or 7 under `hc`)`
- the primary button — a theme-aware pair. Light: darken the fill until a light
  label clears 4.5. Dark and high contrast: keep the bright brand fill and derive
  a near-black label, because dark mode's primary button must read as the
  brightest accent on screen, not a darker cousin. The fill is treated as a
  surface and its label checked against it at the text floor for the theme in force —
  4.5:1, and 7:1 under `hc`, which is the pair that carried the 4.69:1 label.
- selection chrome on the page — `onColor(accent, page, 3.0)`
- the selected-thumbnail ring — `onColor(accent, the sidebar it actually sits on, 3.0)`

Freezing one more hand-picked hex per newly discovered background is the patch
shape; the function is the fix, because a pairing nobody has discovered yet is
still computed correctly, and it keeps working when the user changes the accent.
**Storing a derived color value is a defect.**

Coverage rules: alpha-overlay roles (`--accent-soft`) are evaluated
**post-composite** against each surface they sit on. Surfaces are defined per
render context — *chrome*, *overlay-on-page* (chrome graphics drawn over the
document: selection rectangles and handles, marquee, redaction marks, field
outlines, edit covers — checked at 3:1 against `--page`, which is never a
surface for chrome text but always one for chrome graphics), and *document*
(the PDF's own content and user-colored annotations: not chrome, not checked).
A stored overlay-on-page colour is declared in the `graphic` category with
`@on page`, which is what makes that 3:1 a pair the check evaluates; an accent
companion on the page stays derived.

And the inversion that closes the category: **every rendered
foreground/background pair must resolve to a pair the check evaluates.**
Invariant L16 guarantees no unchecked foreground exists, fill roles that carry a
foreground are themselves surfaces, and **CI exercises the derivation function
across every (context, minRatio) pair** rather than auditing a list of frozen
hexes. Raw `--accent` never carries text or an indicator; small non-text
indicators (the unsaved dot, the slider thumb) use the derived chrome accent
text at its theme's text floor — 4.5:1, or 7:1 under `hc` — and therefore always clear
WCAG 1.4.11's 3:1.

Spacing: control interiors use even values (multiples of 2 px); 4/8 px between
elements; the 8 px grid between layout regions. Mockup page-content art and
brand artwork are content, not chrome — scale and token rules do not apply to
them.

### 10.3 Layout anatomy

- **Menu bar** (amended 2026-09-26, [ADR-0107](DECISIONS/0107-the-menu-bar-is-a-projection.md)): the window's top
  row, 32 px — the application's mark, File · Edit · View · Organize · Comment · Forms · Review · Protect · Tools ·
  Window · Help, and the system's own window controls (Window Controls Overlay) at its end. Alt and F10 reach it;
  Electron's application menu stays `null`, so none of its accelerators exist. **At its centre, the application's own
  commands** (amended 2026-09-27,
  [ADR-0113](DECISIONS/0113-the-applications-own-commands-sit-at-the-centre-of-the-menu-row.md)): Donate in gold and
  Rate Us in violet, projected from the registry — centred while they fit, otherwise just after the last menu, never
  over the menus or the window controls, with a drag track always left; drawn as their icons alone when even that
  cannot hold their labels, and **then the last menus fold into a final *More*** (amended 2026-10-03,
  [ADR-0146](DECISIONS/0146-a-narrow-window-keeps-the-page-and-folds-the-chrome.md)), each folded menu a submenu
  there, decided from a ruler of the menus' names. The row is always one line. **File › Recent** (amended 2026-10-03,
  [ADR-0143](DECISIONS/0143-file-recent-is-the-menu-rows-own-value-control-and-main-keeps-ten.md)) lists every recent
  file main keeps — ten — an unavailable one disabled and saying so, then *Clear list*.
- **Title bar:** below the menu bar — integrated document tabs, the Ctrl+K command search, a light and dark switch,
  and the layout switcher. It gives its whole width to the tabs; the application's own commands left it for the menu
  row on 2026-09-27 (ADR-0113), having been placed here by
  [ADR-0095](DECISIONS/0095-the-title-bar-projects-the-applications-own-commands.md). **The light and dark switch is
  the bar's own control** (amended 2026-10-02,
  [ADR-0132](DECISIONS/0132-the-title-bar-carries-a-light-and-dark-switch.md)), as the layout switcher is: its face is
  the theme a click switches to, and it runs *View › Theme*'s `view.theme-light` or `view.theme-dark` and writes
  nothing itself. While Windows high contrast is on it is disabled, still focusable, with a tooltip saying why.
- **Left section rail:** the eight feature sections — Home, Organize, Edit,
  Comment, Forms, Protect, Review, Tools, the owner's v5 order (amended
  2026-09-26, [ADR-0105](DECISIONS/0105-the-section-rails-order-is-the-owners-v5-order.md))
  — as labeled icons, and at its foot
  the commands placed on `rail` (amended 2026-09-24,
  [ADR-0098](DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md)
  — the owner's design draws Settings there). **A window too short for the
  column folds its last entries into a final *More*** (amended 2026-10-03,
  [ADR-0147](DECISIONS/0147-a-short-window-folds-the-rail.md)): the foot's
  commands first, then the sections from the end, never the active one,
  decided from a ruler of one button's height. Selecting a
  section populates the top tool ribbon. Beside it, one document panel at a
  time — Pages, Bookmarks, Comments, Forms, Layers, Search, Accessibility
  (amended 2026-10-24, [ADR-0265](DECISIONS/0265-accessibility-is-a-panel-of-the-left-strip.md)) —
  switched by a **panel-tab strip** of seven icon tabs (24 px tabs, 14 px icons) at the panel's
  top, with the collapse chevron at the strip's end. The active tab names the
  panel via tooltip and accessible name; there is no separate title row. The
  strip is permanent chrome.
- **Top tool ribbon:** the active section's tools — captioned groups, hairline
  separators, compact 52 px buttons — collapsible.
- **Floating quick toolbar:** a vertical pill on the canvas edge with the
  always-needed tools (select, hand, text selection, zoom in/out, crop,
  snapshot, bookmark, comment); repositionable and hideable; in a page area
  too short for it, its last tools fold into a *More* at its end, by the
  rail's rule (amended 2026-10-03, ADR-0147's extension). Hiding and
  restoring it is the registry command `view.toggle-quick-toolbar` — in the
  palette, on a shortcut, and as a status-bar toggle — so it can never be lost.
- **Canvas** (the star, quiet chrome) → right contextual panel → **status bar**.
  **What the canvas shows follows the active section** (amended 2026-09-25,
  [ADR-0104](DECISIONS/0104-organize-shows-the-pages-as-a-grid-and-page-commands-act-on-the-selection.md)):
  Organize shows every page as a card in a grid — the thumbnail strip laid out
  across the canvas, with its reorder — where pages are selected, and page
  commands act on the selected pages (one reading, `targetPages`); every other
  section shows the reading view. Opening a page from the grid goes to it in
  the reading view, under Home.
  The status bar always carries page navigation: first / previous / an editable
  "page ⁄ total" field (type a number, Enter jumps) / next / last — present
  whenever a document is open, in every layout mode including Focus. The zoom
  cluster is zoom-out button · slider · zoom-in button · current percentage ·
  fit mode, all real controls.
- **Both side panels are collapsible**: a chevron in the panel header collapses
  it; a slim edge handle on the canvas reopens it. State is persisted per panel.
  **The page area keeps a floor of 416 px**, what the minimum window leaves it
  with both panels at their minimums (amended 2026-10-03,
  [ADR-0146](DECISIONS/0146-a-narrow-window-keeps-the-page-and-folds-the-chrome.md)):
  the panels narrow to their minimums first. When the row still cannot hold
  the floor, the right panel and then the left give way to their handles, with
  their open settings unwritten. A panel that has given way opens, when asked
  for, as a sheet over the page's edge until it is closed. `panelPresence.ts`
  is the one writer of both open settings.
- **The right contextual panel holds TABS**, as the left one does (amended
  2026-09-17, [ADR-0083](DECISIONS/0083-the-contextual-panel-holds-tabs-and-the-assistant-is-one.md)):
  **Properties**, which is what it held before, **Assistant**, the owner's
  design for the AI chat — a conversation about the document is read beside the
  document rather than over it — and **Spelling** (amended 2026-10-04,
  [ADR-0156](DECISIONS/0156-spelling-is-reviewed-a-word-at-a-time-beside-the-page.md)),
  where a spelling review shows one word at a time while the page shows it
  marked. One tab open at a time, persisted per person; collapsing the panel
  shuts it and reopening returns to the tab that was open.
- **Layout switcher:** a segmented control in the title bar toggling three
  chrome modes, persisted per user — **Ribbon** (default) · **Studio** (the
  ribbon is auto-hidden; selecting a section opens its full tool set as a
  temporary overlay below the title bar, dismissed on tool choice, Escape or
  click-away) · **Focus** (chrome hidden except the title bar, floating toolbar
  and status bar; Esc returns — the title bar stays because it holds the tabs
  and the way out). Focus supersedes per-panel collapse state; each panel
  restores its own prior state on exit. **The rail's state model is identical in
  every mode**: the active section persists, and selecting a section — including
  re-selecting the current one — is what opens the overlay in Studio. One state
  model, two presentations. **Modes hide chrome, never capability.**
- Everything on an 8 px grid; panels resizable with persisted widths; compact
  desktop density throughout.
- **Start screen** (never a conventional two-column launcher): centered hero —
  the app logo, "PDF EDITOR" letterspaced beneath, tagline "Built For The Way
  You Work" — then one primary green **Open PDF… (Ctrl+O)** button, then a grid
  of six feature shortcuts (Annotate & mark up · Fill & create forms · OCR
  scanned pages · Split & merge · Encrypt & sign · Export anywhere), **each a
  real entry point**. Recent files appear below the grid when they exist: the first four of the list main keeps
  (amended 2026-10-03, ADR-0143), a file that is not there drawn disabled with its state rather than hidden.
  Footer: *Settings*, *About* and *Help centre*, "Press F1 for help" and version + © Tenslor Inc.
  (amended 2026-09-27,
  [ADR-0112](DECISIONS/0112-the-help-centre-is-bundled-articles-and-f1-opens-the-one-for-where-you-are.md): F1 opens
  the Help centre on the article for where the person is, and the keyboard shortcuts move to Ctrl+/; until then this
  read *"Press F1 for keyboard shortcuts"*).
  Drag-drop a PDF anywhere to open — through the preload, so the page never holds
  the path (amended 2026-09-24,
  [ADR-0099](DECISIONS/0099-a-dropped-file-is-opened-by-the-preload-and-its-path-never-reaches-the-page.md)).
  **A recent file shows a picture of its first page, its name, and when and where
  it was last opened** — the picture kept by main from when the document was open,
  the place a branded `DisplayLocation` main writes and no channel accepts, and
  both deleted with the entry (amended 2026-09-24,
  [ADR-0100](DECISIONS/0100-a-recent-file-shows-where-it-is-and-a-preview-both-from-main.md)).

### 10.4 Type, icons and controls

- System font stack (`Segoe UI` first on Windows). No webfonts for UI chrome.
  **The start screen's wordmark is not chrome**: it is the product's name set as
  artwork, in **Marcellus** (SIL OFL 1.1, Astigmatic, the free Google Fonts
  release — never *Marcellus Pro*), bundled because §9.27 allows no remote font,
  its licence in `NOTICE` (amended 2026-09-24,
  [ADR-0100](DECISIONS/0100-a-recent-file-shows-where-it-is-and-a-preview-both-from-main.md)).
- **One icon set: lucide**, consistent stroke, at exactly four sizes with a
  stated use each: **12 px** inline chrome · **14 px** status bar, dense
  controls and the document panel's tabs · **16 px** primary controls (rail,
  floating toolbar, buttons) · **20 px** ribbon buttons. *Corrected
  2026-09-14:* this list read *"12 px panel tabs and inline chrome"*, which
  contradicts §10.3's *"six icon tabs (24 px tabs, 14 px icons)"* and
  `BUILD-PROMPT.md` M3's reason for it, *"primary navigation, not inline
  chrome"*. The specific clause wins, and the list now agrees with it (design
  pass C). Brand artwork is art, not an icon, and is
  exempt. Every icon-only control has a tooltip and an accessible name.
- One primitive set, grown in the primitives package. Stage 0 builds `Dialog`,
  `Button`, `IconButton`, `Input`; the rest (`Select`, `Checkbox`, `Radio`,
  `Switch`, `Slider`, `Tooltip`, `Menu`, `Tabs`, `Panel`, `Toast`,
  `ColorSwatch`) are added the first time a feature needs them — **in the
  package, never ad hoc in the feature.** All keyboard-first. A screen composed
  of anything other than primitives and tokens is not done.
- **Accessibility is enforced at runtime, not by a static lint rule.** The
  obvious static choice, `eslint-plugin-jsx-a11y`, last shipped 2024-10-26 and
  declares no ESLint 10 support, so it is not adopted. The mandated gate is
  axe-core running on every Playwright-rendered screen from Stage 0, with zero
  serious violations — which is the stronger check anyway: it sees composed
  screens and real contrast, where a static rule sees one element's props.
  **It does not see focus order**, which this read *"focus order"* among what
  axe sees until 2026-09-27: axe-core 4.13.0 checks a positive `tabindex` and,
  experimentally, the role of what is focusable (`focus-order-semantics`), and
  no rule checks the order focus moves in — that is the Playwright cases' own
  (`dialogFocus.pw.ts` and the rendered screens). Revisit if jsx-a11y resumes
  releases; it would be a useful second layer, never the primary one.
- Behavior comes from a headless primitive library skinned with our tokens.
  Accessible focus traps, menus and comboboxes are exactly the class of solved
  problem Rule 0 says not to re-derive by hand. The specific library is chosen
  by ADR in Stage 0.

### 10.5 States are designed, not improvised

Every surface explicitly designs its **empty** state, **loading** state
(skeletons where the content's shape is known; progress bars with real numbers
for long operations), **error** state (what went wrong and what to do next), and
**no-key / no-binary** state. **"It just shows nothing" is a defect.**

### 10.5a The error boundary, and the one class component

React has **no function form for an error boundary**:
`getDerivedStateFromError` and `componentDidCatch` are class members, there is
no hook, and an uncaught render error unmounts the entire component tree. So
`BUILD-PROMPT.md` B7's *"React function components only"* is amended by a second
confined exception, alongside the `any` adapters
([ADR-0036](DECISIONS/0036-the-error-boundary-is-the-one-class-component.md)):

> **Exactly one module may declare a React class component:
> `packages/ui/src/ErrorBoundary.tsx`.** It holds error state and renders a
> fallback, and contains no application logic. `monstera/no-class-components`
> is an error over `packages/ui` and exempts that one path, so the exception is
> enforced by the tree rather than remembered.

**The boundary is mounted BELOW the state it protects**, and §10.5 requires a
designed error state; this one additionally promises that recovery is cheap,
which means: after a throw the reader returns to **the same document, the same
page and the same zoom**.

**Placement is necessary and it is not sufficient, measured 2026-09-03.** The
state naming those three lives above the boundary and survives the failure
intact — and a reset remounts the scroller, which seeds its first page as
visible and *reports* it, overwriting the preserved page a moment later. So a
reader who threw on page 40 came back with every piece of state correct and the
view at page 1. The reset therefore **re-issues the scroll request** through the
`goTo` seam that already exists for *put the reader here*, in the same event, so
the remounted view starts where the reader was. The document and the zoom hold
by placement alone; the page needs both.

That distinction is the transferable part: **a view that derives state from its
own mount will overwrite what was preserved for it**, and asking what a remount
*reports* is the question placement does not answer. A renderer that throws
loses no *work* for §2's separate reason: the truth is main's canonical bytes
and the command log.

### 10.6 Motion

120–150 ms, ease-out, on opacity and transform only. `prefers-reduced-motion`
and the reduce-motion setting disable all of it. **Never animate page-wrapper
geometry** — a width or height transition forces a layout pass per frame.

### 10.7 Visual QA

Playwright screenshot baselines for the start screen, each ribbon section, one
dialog and one panel, in **all three themes**, compared by perceptual diff with
a stated tolerance. Exact hashes go flaky on environment updates, and a flaky
gate gets ignored — which is worse than no gate. Baselines are regenerated
deliberately, in their own commit, never as a side effect.

---

## Amendment log

Every entry names the founding clause it supersedes and links its ADR.

| Date | Amendment | Supersedes | ADR |
|---|---|---|---|
| 2026-12-20 | **The order of a right-to-left line is asked in main too** (§3's recognition row; narrows ADR-0172's *in a host*). The recognition layer's writer and the text layer's reading are main's, so `bidiOrder.ts` is reached from the barrel; `bidi-js` loads on the first character at or past U+0590 and not at import. Shaping, subsetting and every read of a font file stay in a host ([ADR-0301](DECISIONS/0301-a-recognised-right-to-left-line-states-its-words-and-a-page-monstera-recognised-can-be-read-again.md) Decision 7) |
| 2026-12-20 | **A recognised right-to-left line states its words, and a page Monstera recognised can be read again** (§3's recognition row; §4's removal rule). A user's report: Hebrew and Arabic were written backwards in the hidden layer, so the word typed was not found. Each such line is a marked span whose `/ActualText` is the line as typed, in a font of its own whose name tells it from an old layer. What a page is made of no longer counts Monstera's own layer; only a recognition a person asks for replaces one. A burn-in cuts an inline statement to the characters still shown, which ADR-0163 left to MuPDF. Rejected: marking the document right to left, which turns its English round; correcting old files unasked ([ADR-0301](DECISIONS/0301-a-recognised-right-to-left-line-states-its-words-and-a-page-monstera-recognised-can-be-read-again.md)) |
| 2026-12-19 | **A watermark may be a picture** (§3's content composition row; §5's asset seam). The owner's request of 20 November. The MuPDF writer draws one shared image on each page, marked and recorded as the words are, so Edit, Remove and Undo need no new rule. Main picks and reads the file; the renderer's command carries a handle where main puts the bytes, so it meets `document.execute`'s signature and certification questions. A changed look is its own command and takes the picture from the watermark it replaces; removing one takes the picture out of the pages' resources. Rejected: optional bytes on one command, a channel of its own, held bytes, a file name in the record, a size in points | ADR-0235 Decision 3, *words drawn onto pages*; ADR-0246 Decision 4, *what the stamp added stays in the page's resources* | [0300](DECISIONS/0300-a-watermark-may-be-a-picture.md) |
| 2026-12-19 | **A Store review is asked for twice a week, with no limit, until a person gives a final answer** (the *Engagement* service of §2's diagram). The owner's decision of 2026-12-19: at least three and a half days between requests, the limit of five removed, the first request unchanged. Opening the Store is no longer recorded as a review: the next request asks whether one was posted. Main keeps the schedule and which question is due; the window chooses a calm moment and looks again while it runs. Rejected: a higher limit, the schedule in the window, a second message for *shown* | E3, *"then every 3 days while unreviewed, max 5 prompts total"* and *"**Rate now** … → sets `reviewedAt`"* | [0299](DECISIONS/0299-a-store-review-is-asked-for-twice-a-week-until-a-person-answers.md) |
| 2026-11-17 | **The update check goes live, as built** (§8's update channel). The owner reverses the dormancy of 2026-10-14: `UPDATE_MANIFEST` is `https://monsterapdf.com/updates/v1/store.json`, the address ADR-0110 proposed, its own commit (`fe3414dd`). What a person sees is as built; the settings row is registered by the live value, and the update button's article is owed and written. | ADR-0110's note of 2026-10-15, *"the check stays dormant at launch"* | [0110](DECISIONS/0110-the-update-check-is-built-dormant-and-reads-numbers-only.md) |
| 2026-11-19 | **A table ruled only across is read from its drawn rules** (§3's *Finding a table* row). The owner's list of 2026-11-19, items 1 and 2: the Supply Agreement's products table read as no table, and the report's Volunteers table as two tables without its header — both drawn with a shaded header band and hairlines across and nothing down, which MuPDF's table hunt cannot enclose (measured, `_review/tableProbe.mjs`). The engine host reads the page's horizontal rules from the drawing; a run of three or more of one width gives the rows, and columns are stripes no character crosses, inside the rules only. `engine/scan-tables` answers these beside a scan's pixel grids; main asks wherever the engine saw no rule down, and an engine table wholly inside one gives way; one merge serves the Excel and Word exports. Rejected: word-gap columns without rules (ADR-0034), strokes in the fills read, a new channel, patching MuPDF, a lower ink threshold | ADR-0073 Decision 1, *a table is the engine's*; ADR-0233 Decisions 1 and 4, rulings from pixels on a picture page only | [0297](DECISIONS/0297-a-table-ruled-only-across-is-read-from-its-drawn-rules.md) |
| 2026-11-17 | **The renderer is served from its own scheme, and a picture is never dropped silently** (§2's renderer hardening; invariant 27's delivery, its list unchanged). A user's PDF drew every page blank: PDF.js decodes CCITT, JBIG2 and JPEG 2000 only through decoders nothing shipped, and a failed decode drops the picture whole, 0 of 16 pages drawn (`pictureCheck.mjs`). Measuring the policy in the worker found it had none: a `file:` worker's scripts never pass the session's header hook, so `WebAssembly.compile` and `new Function` were allowed in the thread that parses every document. The renderer is now `monstera://app/`, whose handler writes the header on every response; PDF.js's JavaScript decoders ship beside the bundle; a dropped picture is named on its page (the second engine's redraw was withdrawn before the build: its answer cannot say what it left out); a rendered test fails on PDF.js's report. The WASM decoders were rejected because they need `'wasm-unsafe-eval'`. | §2's *"CSP set"* as delivered by `webRequest` on a `file://` page | [0296](DECISIONS/0296-the-renderer-is-served-from-its-own-scheme-and-a-picture-is-never-dropped-silently.md) |
| 2026-11-15 | **A host waits for the kept font catalogue being made, and is told of it while it is made** (§3's host list). On a first launch every host that set text before the catalogue host finished read the font folders itself beside it, three reads at once: the font list took 10,943 ms and a block's first faces 5,308 ms. `main` now names the area as the catalogue host starts, a host waits for the file, and `main` leaves a marker where none will come; measured after, 4,933 to 5,459 ms and 862 to 1,452 ms. Rejected: running the catalogue host at below-normal priority, measured slower | ADR-0293 Decision 6's *absent: the host reads the folders*, and its 2026-11-12 correction's *told only once the file is in place* | [0293](DECISIONS/0293-the-font-catalogue-is-read-once-by-a-host-that-holds-no-document-and-kept.md) |
| 2026-11-14 | **Only a PDF that is really gone loses its chat history** (§8). The owner's decision on the stage audit's IIIIIIIII-2: a file another program held with a share lock refused to open, counted as unreadable, and lost its history a day later. Gone is now a not-found file in a folder that is there; a file at the place, readable or not and whichever PDF, and a place that cannot be reached, keep it, and the 24-hour check reads no `/ID`. Rejected: keeping *cannot be read* and listing lock codes, which leaves every refusal not listed to remove history | ADR-0279 Decision 6's *cannot be found or read* and its unplugged-drive clause, and Decision 5's *the old file counts as not found* | [0279](DECISIONS/0279-saved-conversations-are-kept-without-caps-each-in-its-own-file-and-history-reads-one-log.md) |
| 2026-11-14 | **The certification line projects the commands placed on it** (§7's `Placement`). ADR-0291's line at the top of a certified document drew *Check signatures* by looking up its id, a surface naming the commands it draws, which ADR-0102 rejected for the Properties foot as *footer buttons named by id*. Found by the stage audit of `75a59036..658e14df` (HHHHHHHHH-21). `certification-line` joins the union, `certificationLineModel` projects it, and the command carries the placement. Rejected: naming the line a projection as it was; recording it as the line's own control (ADR-0180's exception holds only for what is not a command) | §7's placement union without `certification-line`, and its list of derived surfaces | [0295](DECISIONS/0295-the-certification-line-projects-the-commands-placed-on-it.md) |
| 2026-11-13 | **A certified document is changed only as its certifier allowed, and otherwise as a copy** (§4's save invariants). Recorded after the build, found by the stage audit of `75a59036..658e14df` (HHHHHHHHH-13): ADR-0291 changed four seams and this log named none of them, where ADR-0045, 0051 and 0149 each had a row. The owner's decision of 2026-11-06 (Group 5). A fourth axis of `CommandDeclaration`, `changes`, total over the command union; one constant of what each certification level allows; a refusal in the lane, `certified`, asked before ADR-0149's question and not passed by agreeing to break signatures; serialise options for the copy a change is made on (certification removed, written whole); and a save outcome, `append-refused`, for an appended save the file cannot take. Rejected: deriving what a command changes from its writer, purpose or walk; a second, sterner question that lets the change through; keeping the certification on the copy; removing the signature from it | §4's signature bullet, which named one question before a change (ADR-0149's) and one save shape for a signed document (appended) | [0291](DECISIONS/0291-a-certified-document-is-locked-to-what-its-certifier-allowed-and-worked-on-as-a-copy.md) |
| 2026-11-12 | **A refusal for a document this window closed is the client's own code, and the one door shows nothing for it** (§5's renderer types). After ADR-0292 a close runs ahead of a read this window had queued, and that read answers `document-not-open`; Edit text showed *That document is no longer open* to a person who had just closed it (measured, three rounds of seven). The renderer's client answers `document-closed-here` for a call whose document this window sent a close for; the renderer's `ContractClient` carries it on the channels that declare `document-not-open`, and only `closedHereClient` builds one; `reportProblem` accepts it and shows nothing, and the command-problem dialog's props refuse it. A document `main` lost is still reported. Rejected: a helper each reader calls, never answering the call, a mark checked at `ask`, making the close wait for the reads | §5's *renderer types* derived from the contract unchanged, for the one renderer-only code | [0294](DECISIONS/0294-a-refusal-for-a-document-this-window-closed-is-the-clients-own-code.md) |
| 2026-11-12 | **The font catalogue is read once by a host that holds no document, and kept for the hosts that do** (§3's host list; ADR-0172 Decision 2's per-host read). The owner's route A: the MuPDF host's first load of the catalogue was 3.3–3.9 s of the read on open (`blockFacesCost.mjs`, fresh build), paid again by every new host; kept as a file it loads in 116–164 ms (`keptCatalogueCost.mjs`). A fourth host kind, `catalogue`, through the one host body as ADR-0060's compose host is, with its own principal, owes the probe, a granted area's `open` and `close` and `engine/keep-catalogue`; `main` hands it the two folders and ADR-0237's fingerprint and never reads the file; the area is writable by it alone and readable by the hosts that set text, which check the file against a schema and their own handed folders and read the fonts themselves where it is absent or refused. Never deferred (the owner). Rejected: the hosts that set text writing it (a channel from one document to every later one), `main` reading it, keeping hosts alive, deferring, a copy of the host body | ADR-0172 Decision 2's *each host reads the folders*, ADR-0177's *loaded on the first edit that needs a face*, as the only route; §3's *three hosts* | [0293](DECISIONS/0293-the-font-catalogue-is-read-once-by-a-host-that-holds-no-document-and-kept.md) |
| 2026-11-12 | **Whether a document is unsaved is answered beside a running read, and a read cannot move the version** (ADR-0009 §7, ADR-0274's ordering). The owner's decision: a person pressing × must not wait behind a read. Measured 2026-11-11, `document.unsaved` answered 3.5 to 13.7 s late, every round, behind the read on open. `DocumentService.state` answers a synchronous question over the version and `isDirty` alone, once no write is running or queued ahead of it, beside a running read, and a later write waits for it; a read entry's context refuses `bumpVersion`, `replaceCanonicalImage(From)` and `markSaved`, so the premise that no read moves the version is the lane's. `document.unsaved` takes it. Rejected: every read outside the lane, interrupting the running read, a renderer dirty flag | ADR-0274 Decision 2's *a write waits for the one read already running*, for this question; ADR-0009 §7's *commands, queries and save share one lane*, for this question | [0292](DECISIONS/0292-whether-a-document-is-unsaved-is-answered-beside-a-running-read.md) |
| 2026-11-12 | **Chat history is one sealed file per PDF, on by default, with no caps** (§8). The owner's decisions of 2026-10-31, approved 2026-11-01 and corrected 2026-11-12: one append-only file per PDF named by its place, a section per guard (the PDF's `/ID`, else its size and write time), every record sealed under one data key `safeStorage` wraps; a save reads nothing, opening a PDF reads nothing, History reads only the open PDF's file; Delete really deletes; a section whose PDF is gone is removed 24 hours after it is found gone, only while the person is idle; 1.1.2610.0's history moved over once. Amended before the build, by B4 | §8's chat-history bullet: ADR-0093's `chat-history.json`, off by default, keyed by a path digest, 200 files; ADR-0277 Decision 6's twenty per file | [0279](DECISIONS/0279-saved-conversations-are-kept-without-caps-each-in-its-own-file-and-history-reads-one-log.md) |
| 2026-11-08 | **A feature is not finished until an article teaches it** (§7's opening). The owner's decision of 2026-11-08, after two live features were found with no article. ADR-0112 checked that what an article names exists, and nothing checked the other direction: 50 of 282 commands were listed by no article. Every command is now listed by an article that also says its name, every setting the dialog shows is named by one, or the id has a written reason in `noArticleNeeded.ts`; a stale exemption fails too. Rejected: a count of articles against commands, an article per command, listing the id alone | `BUILD-PROMPT.md` Part H's definition of done, which names no article | [0290](DECISIONS/0290-a-feature-is-not-finished-until-an-article-teaches-it.md) |
| 2026-10-29 | **Every packaged version is tagged, and About links that tag** (§8's packaging; the owner's decision before the Store launch of 1.1.2610.0). One rule in the contract, `releaseTag`, names a package version's tag; the pack step refuses a version whose tag is at another commit, tags the commit it packed, and pushes the tag, failing the pack when the push fails; About's *Source code* and licence links open the running version's tag rather than `main`, so the link is the AGPL's corresponding source. A GitHub release, source only, is made by hand per Store release. Rejected: tagging by hand, tagging in CI (both workflows are read-only), a commit sha in About, and baking the commit into the build. | ADR-0123's pack step; `webPages.ts`' source and licence addresses | [ADR-0276](DECISIONS/0276-every-packaged-version-is-tagged-and-about-links-its-tag.md) |
| 2026-10-29 | **The append-only records were edited once, by the owner's decision, to remove the owner's own machine names.** Before launch the owner's Windows user name and computer name were found in five tracked files, pasted from real measurements: a UNC path in ADR-0009's extended identity measurement (two lines), a profile path in ADR-0023's packaged-host failure output, an ACL listing in ADR-0027's `icacls` reading, the same UNC path in one `docs/JOURNAL.md` table row, and a comment in `packages/kernel/src/documentIdentity.ts`. Each now reads a placeholder that keeps the evidence's meaning (`\\HOST\C$\…`, `C:\Users\<user>\…`, `HOST\<user>`); no figure, result or conclusion changed. A research script's note author, a short form of the computer name, became a neutral word. **History is not rewritten** (the owner chose this over a rewrite; B10 stands): the names stay in earlier commits, in one commit message and as the author email of the early commits. The rule is otherwise unchanged: ADRs and the journal are corrected by an appended note, never edited. The class is closed by `scripts/lib/machineNames.mjs` at pre-commit, which reads the committer's own user and computer names from the operating system at commit time, so no list of them is ever written, and refuses a staged file holding either, without printing the value. | `CLAUDE.md`'s record rules for ADRs and the journal (this edit only) | — (the owner's decision of 2026-10-29) |
| 2026-10-27 | **A document's lane runs a write before a queued read, and drops a read the write has made pointless** (ADR-0009 §7's ordering). One entry still runs at a time and nothing interleaves; when one ends the lane takes the oldest queued write (a command, undo, redo, save, close, unlock, a rebuild) before the oldest queued read, and a read that names the version it is for answers `stale-target` without running when it starts at another. A running read is never interrupted, so a save waits for at most that one. Measured on the owner's laptop: the finish waited behind the read on open (0.9 s), the check after a save and the font list's read, 3.8 s against 1.50 s. Rejected: reads outside the lane, cancelling a running read, a second lane, faster reads alone | ADR-0009 §7's first come first served, which §7 never argued | [0274](DECISIONS/0274-a-documents-lane-runs-a-write-before-a-queued-read.md) |
| 2026-10-27 | **Text set at an angle is edited in its own frame** (§3's in-place editing row; [ADR-0273](DECISIONS/0273-text-set-at-an-angle-is-edited-in-its-own-frame.md), superseding ADR-0181 Decision 7). Turned, vertical, slanted and mirrored runs are read and grouped in their frame and cross with it; the editor draws them through the page transform with the frame composed before it, and the operator writer applies the frame once to the CTMs it reads, so its one layout writes them. The contract's angled counts are removed. |
| 2026-10-27 | **Each surface subscribes to the answers of the commands it places** (§7's projections). The commands' answers move from a context every surface takes to a store each surface subscribes to through the hook it projects with, for the commands its placement can show, derived from the registry and never listed by hand; `App` writes the store and does not subscribe, so a Bold press renders the Bold controls and not the shell. | ADR-0258's correction of 2026-10-26 (the context carries every answer) | [ADR-0272](DECISIONS/0272-each-surface-subscribes-to-the-answers-of-the-commands-it-places.md) |
| 2026-10-26 | **The editor shows each word in the face that will draw it; no font is built from glyph drawings** (§3's in-place editing row). The owner's font rule for the rebuilt editor: an unchanged word in the face PDF.js already loaded for its font, else the writer's face; a new word in the face the writer will write, answered once when a block opens (`document.blockFaces`). Measured first: PDF.js 6.2.108 loads a face that draws the run's own text for embedded TrueType, Type 1, CFF and WinAnsi subsets, none for Type 3 or a standard font not embedded. The host-rebuilt sfnt font and the path-built font, and the `document.runFonts` byte crossing that carried them, are removed. **Rejected:** keeping the rebuilt font for unchanged words, since PDF.js's face is the page's own and costs nothing; matching PDF.js's fonts by name, since two subsets share one | ADR-0175's rebuilt run font and ADR-0238's path-built font, as the §3 row stated them | [0271](DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md), section 3; [0175](DECISIONS/0175-the-typing-box-draws-a-run-in-its-own-font-rebuilt-in-the-host.md) and [0238](DECISIONS/0238-a-run-whose-program-is-not-an-sfnt-is-drawn-in-a-font-built-from-its-drawn-glyphs.md), corrections of 2026-10-26 |
| 2026-10-26 | **A block that grows overlaps what is below it; nothing is pushed** (§3's in-place editing row). The owner's decision for the rebuilt editor: growth is a reminder that there is a limit to what can be edited, and pushing text down only scatters other text on the page. The read stops naming each block's column and room, the edit stops carrying pushed blocks, the writers stop moving them, and `main` stops moving markup after them; the line-ownership code built the same day for pushed lines goes with it unless the import graph shows another caller. **Rejected:** keeping the push behind a setting; pushing only within a form | ADR-0249's push, as the §3 row stated it from 2026-10-16 | [0271](DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md), section 11.1; [0249](DECISIONS/0249-a-paragraph-that-grows-pushes-the-text-below-it-down.md), correction of 2026-10-26 |
| 2026-10-25 | **The founding record was edited once, by the owner's decision, to remove the names of other products.** Its two benchmark lines (the target quality, and the benchmarks of Part M1) named another PDF product; they now read *professional standards* and *professional desktop PDF editors*. Nothing the project builds or promises changed. The owner lifted the founding record's immutability for this one edit only; **the rule is otherwise unchanged**: `BUILD-PROMPT.md` is never edited, and this law supersedes it where they differ. The same day every tracked file was cleared of other PDF products' names (the owner: *"I dont want to invite trouble"*). | `BUILD-PROMPT.md`'s target-quality line and Part M1's benchmarks (wording only) | — (the owner's decision of 2026-10-25) |
| 2026-10-24 | **Text inside a form is edited in the form's own content, as text on the page is** (§3's in-place editing row). The owner: no button and no note about unpacking; a person who clicks text expects to edit it. Each placement of a form showing text is read as a page MuPDF builds in memory and PDFium reads; an edit is the operator writer's on that form's stream alone; a form used elsewhere is first copied for this placement. **Rejected:** unpacking automatically (moves text, measured); inlining forms into the page; PDFium | ADR-0232 Decision 5 and its correction; ADR-0266's correction that packed text is not offered | [0269](DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md) |
| 2026-10-24 | **Find & replace and spelling replacements write through the block writer** (§3's in-place editing row). The owner's answer B: they reached page text through PDFium's whole-page rewrite (`replaceAllText`, `replaceTextAt`), ADR-0266's defect. A Replace all is one `editTextOperators` per page the search finds the query on, the blocks' words spliced by the one `replaceMatches` with the find bar's matcher, the pages one undo step; a spelling replacement of one word is one block's edit. **Rejected:** a document-wide MuPDF command; keeping PDFium behind its read-back | the find bar's and spelling review's `replaceAllText` / `replaceTextAt` | [0267](DECISIONS/0267-find-replace-and-spelling-write-through-the-block-writer.md) |
| 2026-10-24 | **Edit text writes what the person typed, and never refuses it** (§3's in-place editing row). The owner's rule after the whole-page rewrite went: every refusal left was a reader disagreeing with a correct write — 157 edits of one document refused for reading several blocks in the wrong order, the link-marker refusals, four for a character no face drew. Neither read-back refuses; a difference is logged as a writer defect. The guarantee that nothing outside the edited block changes is checked on every write, logged when it fails, and proven 0 over the corpus. A word is always set in some face. **Rejected:** keeping the read-backs as gates; dropping the checks; writing past the four preconditions that would touch other bytes | ADR-0266 Decision 4, ADR-0176 Decision 6 as gates; ADR-0177's end of the chain | [0270](DECISIONS/0270-edit-text-writes-what-the-person-typed-and-never-refuses-it.md) |
| 2026-10-24 | **Edit text writes only the edited block's own instructions: the operator writer is its default** (§3's in-place editing row). The owner's item 3: every edit of a designed brochure was refused, because PDFium's page rewrite wrote all of a page's objects again and merged two font subsets of one name, re-fonting 1,310 untouched characters. Every Edit text change now goes to `editTextOperators` and PDFium writes none: on pages with text packed inside a form its rewrite was measured disturbing every edit, so packed text is not offered until MuPDF can inline it; MuPDF's reading checks only the lines the edit set, which also ends the refusals of paragraphs with raised reference markers (item 4), and a line a wrap pushes down is carried, not set again. **Rejected:** falling back to PDFium on a refusal; renaming the page's subsets; patching PDFium; keeping PDFium the default behind its read-back | ADR-0176 Decision 1 and Decision 6's MuPDF reading | [0266](DECISIONS/0266-edit-text-writes-only-the-edited-blocks-own-instructions.md) |
| 2026-10-24 | **Accessibility is a panel of the left strip, with its own tab** (§10.3). The owner's T3: the ribbon's *Accessibility check* and *Reading order* took over the left panel's body, displacing the tab on show. Accessibility is now the strip's seventh tab, the commands choose it at their view, and nothing else is displaced; a view's mark is drawn while that tab is on show. | ADR-0189 Decision 2 | [ADR-0265](DECISIONS/0265-accessibility-is-a-panel-of-the-left-strip.md) |
| 2026-10-23 | **Edit object returns, and an edit changes only the bytes of the object it names** (§7's `Placement`: the `object` menu context and a ribbon menu's `menuRuns: 'last'` return). The owner's approved design (cloud run 17): R20 removed the tool because PDFium wrote the whole page again after any change and a font it could not write back refused the edit. Now PDFium only reads; every edit is a MuPDF splice of the one object's bytes in the page's own content, every other byte copied. Drawn objects through one `editDrawnObject` command (place, recolour, arrange, delete), text blocks through the operator writer, stamps through their own writer; the arrange carries the object's drawing state, and the one crop it cannot avoid is refused in one line. Proven before the build by a kernel check. The context line also names `field`, which `placement.ts`' `MenuContext` carries and this line did not (read 2026-10-23 at eb16f52b) | the 2026-10-21 row below, for the tool and its menu | [0264](DECISIONS/0264-edit-object-returns-and-an-edit-changes-only-the-bytes-of-the-object-it-names.md) |
| 2026-10-23 | **A submission may send the whole document, streamed, and may go to a mail app through the Share sheet** (§9's network rule; the contract's submission formats). The owner's C2: the guarded POST writes its body a part at a time from a length and a read, so the whole document is staged and posted from a file and never held in `main`; a `mailto:` submission offers the Share sheet with the data as a file, beside the mail app route, with the address shown and Copy. Written as ADR-0261 on the cloud branch and renumbered at the merge. | ADR-0259 Decision 6, its rejected *Attaching the data to an email*, and its correction of 2026-10-22 item 1 | [0263](DECISIONS/0263-a-submission-may-send-the-whole-document-and-may-go-through-the-share-sheet.md) |
| 2026-10-23 | **Every command answers the pages it changed** (§4, §6). The owner's N2: the strip and the main view redrew every mounted page on every version, and the strip's cards held the drawing slots the changed page waited for. Each kind declares its pages — all, none, a rule, or reported — and only a declaration the per-kind drawing check covers may name fewer than all. | — | [0262](DECISIONS/0262-a-command-declares-the-pages-it-changes.md) |
| 2026-10-23 | **A page command is shown at once from the pages already drawn** (§6). The owner's N1: rotate, move and delete took 0.5–0.9 s to show, a field design change 0.7 s and an Edit text commit 1.0 s, because nothing was drawn before the page drew the new version. A page plan made at dispatch is drawn from the pixels already on screen and handed over by ADR-0257's rule; the editor's words stay until the page draws them. A field's design change, measured already meeting its targets, was left as it was. | ADR-0257's scope (Comment marks only) | [0261](DECISIONS/0261-a-page-command-is-shown-at-once-from-the-pages-already-drawn.md) |
| 2026-10-23 | **Low memory is answered silently; the notice is withdrawn** (§5, §6). The owner's decision of 2026-10-22: the "low on memory" toast is removed with its event, `app.memory-low`, so `main` has no way to tell the renderer and the renderer nothing to listen for. Idle hosts still stop on every computer and the log line still carries the figures. | ADR-0253 Decision 4 and its corrections of 2026-10-19 and 2026-10-21 | [0253](DECISIONS/0253-a-failure-is-called-out-of-memory-only-when-that-is-proven.md) |
| 2026-10-21 | **A push button runs an ordered list of standard actions, each by the route that already owns it** (invariant 24; §9's network rule; the contract's push-button action). The owner's R22: a button's Action offered only *None* and *Reset the form*. A button now carries actions per trigger (mouse up, down, enter, leave) — go to a page, a web link, reset, show or hide fields, print, import form data, submit, open a file — written as the standard's own actions; a press names the button and the step, and the kernel or `main` reads the action from the document; whatever leaves the machine or opens something asks first; a submission is POSTed through ADR-0061's guard. Scripts and `Launch` are kept and never run. Rejected: running scripts, `Launch`, the renderer naming an address or a path, a second reset, attaching data to an email (nothing here binds Simple MAPI), one command for a whole press | the push button's one `buttonAction`, none or reset (the owner's F7, no ADR) | [0259](DECISIONS/0259-a-push-button-runs-an-ordered-list-of-standard-actions-each-by-the-route-that-owns-it.md) |
| 2026-10-21 | **The status bar's start says only what the tool in hand does; tips are withdrawn** (§7's registry table, its Settings row and its status bar clause). The owner's R24: with Highlight area on, the line read the tool's instruction, *Esc gets you out*, and then *"Redo: press Ctrl+Y."*, a tip about something else read as part of the instruction. The status bar was the tips' only place, so the tips registry, its round and switch, and `background?` on a setting, which only the round declared, are removed rather than left with no reader. | the 2026-10-04 rows below that registered tips and `background?` | ADR-0159, 0160 (each with a correction of 2026-10-21) |
| 2026-10-21 | **The React Compiler is switched on** (the renderer's build). The owner's R19, app-wide: each command's answer moved its document's version and rendered the whole shell — one 53 ms render on an erasure, the rest of the work every child of `App` rendering again. ADR-0004's pin of the compiler is now run; with it, the React work per erasure fell from a median of about 170 ms to about 95. | ADR-0004's unused pin | [0258](DECISIONS/0258-the-react-compiler-is-switched-on.md) |
| 2026-10-21 | **A released mark is held in its final look until the page draws it** (§6). The owner's answer to R19 (a): every Comment tool showed a placeholder — an accent box or outline, an empty text box, or nothing — for 0.5 to 1.3 s after the release, and trimming the pipeline cannot reach 150 ms. The held shape is now the command's look, in the mark's own style, held by one holder per page for every route, and handed over by R17's rule. | ADR-0166's *What this does not do* (PDF.js can leave one annotation out, R17) | [0257](DECISIONS/0257-a-released-mark-is-held-in-its-final-look-until-the-page-draws-it.md) |
| 2026-10-21 | **Edit object is withdrawn from the application** (§7's `Placement`: the `object` menu context and `menuRuns` leave; the engines' object commands leave with them). The owner's decision of 2026-10-21 (R20): on a design tool's brochure the tool refused a heading's colour change and every move of a body text object, and took seconds to pick and apply. Removed from the registry, the contract and both engines, not hidden; what other tools share stays — Comment › Image's picture marks, and Edit text's read of the page's objects. | the 2026-10-04 and 2026-10-14 rows below that made Edit object and its menu | ADR-0153, 0240-0244 (each with a correction of 2026-10-21) |
| 2026-10-20 | **A fourth shim export is withheld: change-history validation** (§3's engine paragraph). DEBIAN-CVE-2026-112036, a double free in MuPDF 1.28.0's signature-locking field lists, reached only through `wasm_pdf_validate_change_history`; the owner's answer of 2026-10-20 shut the door rather than watch it. The export scan now also refuses a DLL carrying a withheld symbol, and the object model's count is 536 (read 2026-10-20 by `proof:enginesurface` after the withholding; the 539 it replaces was not re-read, so when it went stale is not known). | "Three exports are withheld" | ADR-0124 (the WITHHELD mechanism) |
| 2026-10-19 | **A text block is placed by the operator writer, by the one placement matrix** (§3's in-place editing). R11: a text object dragged in Edit object was refused in its font's name, because PDFium regenerates every text object on the page. The operator writer carries a placed block's operators verbatim under one `cm` (exact on 13 font kinds); a placement may name its box and then takes ADR-0243's matrix | ADR-0240 Decision 4, ADR-0242 Decision 3 (text keeps PDFium's route) | [0240](DECISIONS/0240-an-objects-placement-is-edited-where-it-is-drawn.md), [0242](DECISIONS/0242-edit-object-picks-text-by-the-block-edit-text-reads.md), corrections of 2026-10-19 |
| 2026-10-19 | **A Type 3 run's face is read from its descriptor, by MuPDF** (§3, §5). R13: a bold lead-in on a page of Type 3 fonts opened in a plain sans, because PDFium reads such a font as no name and no weight. One engine read, `engine/text-faces`, on pages the operator writer edits; `main` fills only runs PDFium left unnamed | §3's "a Type 3 run is drawn in its kind of face" with no kind known | [0256](DECISIONS/0256-a-type-3-runs-face-is-read-from-its-descriptor-by-mupdf.md) |
| 2026-10-19 | **The no-room warning is withdrawn; push-down stays** (§3's in-place editing). The owner's review of 0.1.16.0, R10: the editor's sentence misled, and showed on table cells as they were opened because the editor counted a line it rewrapped at open as growth. With no room the words are written as typed and nothing below moves | ADR-0249 Decision 5's warning and locked decision 5 | [0249](DECISIONS/0249-a-paragraph-that-grows-pushes-the-text-below-it-down.md), correction of 2026-10-19 |
| 2026-10-19 | **The operator writer keeps a line's reading order, and sets a word across the page's fonts** (§3's in-place editing). R13: the new object went before a text object still holding the line's kept words, MuPDF read the line out of order and a correct edit was refused; and a word no one page font carried was dropped with nothing reported | ADR-0176 Decisions 4 and 5 | [0176](DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md), corrections of 2026-10-19 |
| 2026-10-18 | **The release gives the window a new renderer process** (§5, §6). The memory walk's M5 after a long session: 481 MB closed against 355 at the start, with ADR-0252's reload. Measured: a reload in the same renderer process kept it (469 MB, a second pressure signal 461), a new process for the same window gave it back (353). `main` now loads an empty `data:` page, clears the window's history (the back/forward cache held the old page and its process), waits for the old process to exit and loads the page again: 361 MB, a new process id | ADR-0252 Decision 3's reload | [0252](DECISIONS/0252-a-closed-and-idle-window-gives-its-renderer-back.md), correction of 2026-10-18 |
| 2026-10-17 | **A failure is called *out of memory* only when that is proven** (§5, §6). The owner's decision of 2026-10-17. A host killed at its memory budget reached the person as `internal`; a renderer that ended out of memory left a dead window; low memory was a log line. Now: `out-of-memory`, a declared failure on the three channels that change a document, with the computer's figures and other programs named only when memory was short; a renderer that ends is reloaded and given back its documents (`document.held`), told why (`app.rendererEnded`); `app.memory-low` is one calm notice per spell | §6's renderer had no recovery from its own end | [0253](DECISIONS/0253-a-failure-is-called-out-of-memory-only-when-that-is-proven.md) |
| 2026-10-17 | **A window with no document gives its renderer back** (§5, §6). The owner's addendum 2 item 3, measured: 518 MB with every document closed against 357 at the start; the pressure signal gave back 29, a reload 156. The last close sends the signal; a minute idle with nothing open, the renderer asks `app.releaseMemory` and `main` reloads it | Nothing withdrawn | [0252](DECISIONS/0252-a-closed-and-idle-window-gives-its-renderer-back.md) |
| 2026-10-17 | **The open text editor's context menu is its own, not a projection** (§7), recorded late. Decided on 2026-10-06 in ADR-0180's correction of Decision 8 inside feature commit `7ec632f7`, whose diff did not touch this file, against B4's order (finding VVVVVVV-21). The menu's first section is the replacements for the word under the pointer, which are not commands; its Edit verbs are the Edit menu's through `window.edit` | §7's *context menus … are all derived from placements*, for this one menu | [0180](DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md), correction 2026-10-06 |
| 2026-10-17 | **A view behind for a minute is parked** (§6). The owner's addendum 2 item 4, measured first: after a minute behind, a background tab still held 8–25 MB, all in the renderer, and closing an engine session gave the host back 0 MB in twelve closes. A layer behind for 60 s whose document has had no command applied and has none in flight mounts nothing; its store and engine session stay; shown again it is rebuilt hidden and comes forward drawn. Rejected: a parked layout without a parse (a second model of the pages), dropping the engine session (measured nothing to gain), parking on leaving (a rebuild on every switch) | §6's *"nothing is … re-parsed"* gains its one exception, for a document with nothing to lose | [0129](DECISIONS/0129-an-open-documents-view-lives-until-it-closes.md), correction 2026-10-17 |
| 2026-10-17 | **A region too large for Claude is read in tiles, and joined** (§3's *Finding a table* row, and the network recognition route). The owner's decision on IIIIIII-8: Claude's OCR and table read refused a region no scale at or above 72 dpi fits into the model's image limits, and recognition reads characters, so a lower floor is the wrong answer. Such a region is read in overlapping tiles at the route's own scale, one request each; words are kept by the tile whose core holds their centre and lines joined across a seam; a table is read in full-width bands whose rows carry their place, and continues across a band where it meets the seam on both sides with the same columns. Rejected: a lower floor, refusing, tiles without overlap, joining tables by matching text, sending tiles at once | Nothing withdrawn | [0255](DECISIONS/0255-a-region-too-large-for-claude-is-read-in-tiles-and-joined.md) |
| 2026-10-17 | **A command that places on pages skips a page that shows nothing, and names it** (§5). The owner's decision on PPPPPPP-12: a header and footer, Bates numbers, a watermark and a background stamp every target page that displays something; one that displays nothing is left as it is instead of refusing the command. `main` reads which in the lane before the command (a null in `engine/page-geometry`'s `boxes`, each page's displayed box from the writers' own `displayedBox`), and `document.execute` answers them as `skippedPages`, required and empty for every other command. Rejected: carrying them out of each writer (a pdf-lib apply answers bytes alone), the renderer's view model (a second rule), refusing | Nothing withdrawn | [0254](DECISIONS/0254-a-command-that-places-on-pages-skips-a-page-that-shows-nothing-and-names-it.md) |
| 2026-10-17 | **A host reaches its pipe before it loads its handlers** (§3). The owner's addendum 2, item 2: two first documents were poisoned on 2026-10-16 when the MuPDF host missed the ten-second connect bound twice. The host reached its pipe only after evaluating its whole module graph, 293 files whose load is file calls and compilation that a cold or busy disk multiplies, so the bound measured a load rather than a start. Each entry now binds its engine, connects, then loads its handlers; a request sent meanwhile waits in the socket. The bound is unchanged. | Nothing. ADR-0023's bound is kept and now covers what it was said to cover | [0251](DECISIONS/0251-a-host-reaches-its-pipe-before-it-loads-its-handlers.md) |
| 2026-10-16 | **The font picker draws each family in itself** (§3's in-place editing row). The owner's item 2 and locked decisions 6 and 8: an installed family by `local()` under its face's full name, read by the host that lists it; a bundled family as bytes on `fonts.bundledFace`, a fourth byte crossing beside ADR-0175's, whose request is a closed enum the schema enforces and which `main` answers from a table keyed by it; a name neither can draw in the interface font, marked as not previewed. §9.27 unchanged. **Rejected:** copying the bundled fonts into the renderer's bundle, no preview for bundled fonts, a channel taking a file name or a free family, a `url()` font rule | ADR-0175's *three* sanctioned byte crossings | [0250](DECISIONS/0250-the-font-picker-draws-each-family-in-itself.md) |
| 2026-10-16 | **A paragraph that grows pushes the text below it down** (§3's in-place editing row). The owner's decision of 2026-10-16 and their five answers the same day: the text below a block in its column moves down by what the block grew, in the same command and undo step; the margins and the room are the page's own (the bottom margin mirrors the top, a block wholly inside it is the footer); where the push would pass the room nothing moves, the edit is written as typed, and the open editor says so first with the overlap highlighted; markup on moved text is moved by MuPDF in the same step (ADR-0200). **Rejected:** keeping the overlap, warning only, finding the column in the writer, a renderer-worked move, PDFium writing annotation geometry, the renderer moving the markup, a fixed footer band | ADR-0096's stated limit *"a block that grows pushes its own lines down and nothing else"*, and its Decision 3 for one consumer | [0249](DECISIONS/0249-a-paragraph-that-grows-pushes-the-text-below-it-down.md) |
| 2026-10-15 | **A signature is made over a digest read from the prepared file** (§ the signing row). The owner's item 18: `main` no longer holds the prepared document whole to sign it. The host's file is copied into `main`'s own storage (`copyAnnounced`), checked and hashed a range at a time, signed as a digest by a PKCS#7 builder held byte-identical to `P12Signer`, and filled in place. Amends ADR-0148 and ADR-0054's signer. [ADR-0248](DECISIONS/0248-a-signature-is-made-over-a-digest-read-from-the-prepared-file.md). |
| 2026-10-15 | **Page pixels are held for the pages in use, under one memory limit** (§6). The owner's run 4 item 13d and addendum 4's item 7, after a widely used PDF editor's model: a page's canvas is mounted while it is on screen and for the one page after the last on screen, and every canvas holding page pixels counts its bytes in one ledger, `pixelLedger.ts`, against the *Memory for pages* setting (Automatic, a quarter of physical memory, which `app.info` carries from `main`; or 512 MB to 4 GB). The page ahead is drawn only within the limit. Thumbnails and search data were already made on first use and are proven, not rebuilt. **Rejected:** the one-viewport margin capped by the limit, a least-recently-shown cache, counting PDF.js' internal caches, a typed number of megabytes | the reading list drawing the pages on screen alone: its one-viewport margin never reached past the scroll box, measured the same day (ADR-0247's correction) | [0247](DECISIONS/0247-page-pixels-are-held-for-pages-in-use-under-one-memory-limit.md) |
| 2026-10-14 | **A picture, a form or a shape is moved where it is drawn, by MuPDF** (§3's in-place editing row; recorded 2026-10-15, audit finding IIIIIIII-4, a day after the ADR, which no commit had logged here). The owner's E1: moving any object failed for a font, because PDFium's `FPDFPage_GenerateContent` regenerates every text object on the page and a font it cannot write back loses text at read-back (85 text objects edited, 68 saved, measured). `placeDrawnObject`, routed to MuPDF, wraps the object's own instructions in the content stream; `textOperators.ts`' one numbering gains the drawn kinds; a path that also sets the clip is not wrapped; a text object keeps PDFium's `placePageObject`; undo is the checkpoint; one stream after the edit. ADR-0242 to ADR-0244 extend it (a text block moved as one, a turn in the placement, Arrange through PDFium's own list). **Rejected:** regenerating only the object's stream in PDFium, a second MuPDF lister of objects, wrapping a text object in `q cm Q` | §3's *an in-place edit is PDFium's*, for a picture, a form or a shape moved or resized | [0240](DECISIONS/0240-an-objects-placement-is-edited-where-it-is-drawn.md) |
| 2026-10-14 | **A ribbon menu may run its last choice from its face** (§7's ribbon placement). The owner's E2: pressing Edit object did nothing, because a named menu's face only opened it. `menuRuns: 'last'` draws the face as the member chosen last in this window (the first until then) beside a chevron that opens the menu; every member declares it or none does. Forms › Data is unchanged. **Rejected:** a fifth *Edit object* command; always the first member; every menu a split button | ADR-0101's *one button opening its commands*, for a menu that declares it | [0241](DECISIONS/0241-a-ribbon-menu-may-run-its-last-choice-from-its-face.md) |
| 2026-10-14 | **A background view draws nothing** (§6). The owner's run 4 item 13c: seven documents held 759 MB in the dev build against 325 MB in a widely used PDF editor. A layer behind keeps its parser, its slots' measured sizes and its scroll offset, and mounts no page canvas, so its pixels and decoded images are given back; coming forward redraws the pages in its margin from the kept parse. Takes ADR-0129's fourth rejected alternative, whose reason weighed the switch and not the memory | §6's *"its drawn pages and thumbnails … is mounted from open to close"* | [0129](DECISIONS/0129-an-open-documents-view-lives-until-it-closes.md), correction 2026-10-14 |
| 2026-10-14 | **A run whose program is not an sfnt is drawn in a font built from its drawn glyphs** (§3's in-place editing row). The owner's A1: a serif page with bold lead-ins turned plain sans while edited. Where an embedded program offers no font for the editor — Type 1, bare CFF, a TrueType one whose glyphs do not read as the page's — the PDFium host writes an OpenType font with CFF outlines from `FPDFFont_GetGlyphPath` and `FPDFFont_GetGlyphWidth`, the page's characters only and nothing of the program. Measured: a CFF-built and a Type 1-built font load in Chromium 151 and set at PDFium's widths. **Rejected:** wrapping a bare CFF program as it is, converting Type 1 charstrings in the host | ADR-0175 Decision 1's *only from an embedded sfnt*, and its rejected *building a font from PDFium's glyph paths* | [0238](DECISIONS/0238-a-run-whose-program-is-not-an-sfnt-is-drawn-in-a-font-built-from-its-drawn-glyphs.md) |
| 2026-10-13 | **About carries no line about updates** (ADR-0236's correction). The owner's Part 7 C: remove every reference to updates in About, the line drawn on a run that asked monsterapdf.com included. Where a person learns that a check contacts the site is the *Check for new versions* setting, registered when the check goes live (ADR-0110) | `BUILD-PROMPT.md` E4's *"Update checks are the only phone-home in the app, and the About panel says so"*, its second half | [0236](DECISIONS/0236-about-says-what-monstera-is-not-how-it-is-updated.md) |
| 2026-10-13 | **About says what Monstera is, not how it is updated.** The owner's O1: the install channel's updates sentence goes, and two short lines say what Monstera is. The line that says a run asked monsterapdf.com stays, drawn only on a run that did (ADR-0110), which is E4's other About clause. | `BUILD-PROMPT.md` E4's *show "Updates are managed by Microsoft Store" in About* | [0236](DECISIONS/0236-about-says-what-monstera-is-not-how-it-is-updated.md) |
| 2026-10-13 | **Watermark, headers and footers, and Bates are drawn by the MuPDF writer in the text boxes' faces** (§3's content composition row). The owner's L3: one font path, every font in the picker. They drew with pdf-lib's three standard fonts, WinAnsi only, beside the one typesetter every text box takes. They move to the MuPDF live-session writer and set their words with `settersFor`; the base 14 still write what they wrote; undo stays a checkpoint. **Rejected:** embedding the catalogue's faces through pdf-lib (a second font path), an inverse that leaves added resources behind | §3's *"drawing onto pages (watermark, headers/footers, Bates …) — @cantoo/pdf-lib"* | [0235](DECISIONS/0235-stamps-are-drawn-by-the-mupdf-writer-in-the-text-boxes-faces.md) |
| 2026-10-13 | **A PDF/A export names what it left out, in plain words, at a level the person chose** (§3's PDF/A row). The owner's N7: a console window flashed, the result quoted Ghostscript, and the Note it named as removed was still in the file. Measured with Ghostscript 10.02.1 on a note the app wrote: the Note is kept and its Popup, which carries no `/F`, is dropped as *non-printing*; given a Print flag the Popup is kept but `pdfwrite` cuts its `/Parent` and the note's `/Popup`, so it cannot be kept as a pop-up at all. A copy is prepared in the compose host first: markup is given the Print flag and an appearance, pop-ups and the annotation kinds PDF/A forbids are removed there and named by kind and page, and the output's own `pdfaid` declarations and output intent are checked as it streams. Every contained process starts with no console | §3's *"every line saying something is not permitted in PDF/A is shown to the person as what was removed"* | [0075](DECISIONS/0075-pdfa-2b-is-ghostscripts-pdfwrite-and-what-it-removes-is-reported.md) |
| 2026-10-12 | **Packed text is unpacked by the edit that changes it** (§3's in-place editing row). The owner's B1.26, approved in the text editing review's Phase 4. Text inside a Form XObject was editable only after a separate *Unpack it* command. The promotion is deterministic and a block edit's undo is a checkpoint, so main's read promotes in memory where text is packed, and the edit sent from that read promotes in the same command. Rejected: unpacking when a page is opened (changes a document only looked at), unpacking every form on every edit (copies text-less forms onto pages), keeping the separate step | ADR-0096's *a block edit writes the objects the read named*, and the FEATURES row's *Unpack it* as the route | [0232](DECISIONS/0232-packed-text-is-unpacked-by-the-edit-that-changes-it.md) |
| 2026-10-12 | **A list box's options are drawn by Monstera** (§3's appearance-stream row). The owner's A6.1. Measured on the owner's form: a single-choice fill marks the widget, MuPDF's redraw at the save draws the frame and an empty text block, and the list's options are gone from the page and from a flatten; a several-choice fill keeps the old appearance and shows no choice. Every list box joins ADR-0229's step, which draws its options from `/TI` and highlights the chosen ones. Rejected: writing a single choice through the object (shows no choice), keeping the arrived appearance, pdf-lib at fill time | §3's appearance-stream row as amended 2026-10-12 (ADR-0230) | [0231](DECISIONS/0231-a-list-boxs-options-are-drawn-by-monstera.md) |
| 2026-10-12 | **A field's border style and check style are drawn by Monstera** (§3's appearance-stream row). The owner's A3.1. Measured: MuPDF and pdf-lib draw every `/BS /S` solid and one check whatever `/MK /CA` says, and MuPDF never redraws a button on a toggle. The keys are written by pdf-lib's edit; a text field or dropdown with a border that is not solid is drawn by ADR-0229's step, its border colour lifted for MuPDF's base; a tick box and a radio are drawn by Monstera's pdf-lib provider as vector shapes. Validate is a number range as data in `/AA /V`, checked where the field is filled. Rejected: leaving it to the engines, ZapfDingbats glyphs, a second step | §3's appearance-stream row as amended 2026-10-11 | [0230](DECISIONS/0230-a-fields-border-style-and-check-style-are-drawn-by-monstera.md) |
| 2026-10-11 | **A form field in a real font has an appearance Monstera draws** (§3's appearance-stream row). The owner's A8.4. MuPDF draws a field's value in its three `/DA` faces alone (measured: an embedded font named by `/DA` is painted in Helvetica), and pdf-lib embeds no font file here. The family is a private `/MonsteraFamily` on the field, written by pdf-lib's create and edit beside `/DA`, which keeps the base 14 nearest; one finishing step draws the value with the text box's typesetter over MuPDF's empty-value appearance, after every MuPDF redraw and after a pdf-lib field command that touched a marked field. Text, multiline, comb and combo fields; the other kinds are offered the standard faces alone. Rejected: a whole font in `/DR` left to MuPDF, fontkit for pdf-lib, moving field editing to MuPDF | §3's appearance-stream row, where MuPDF drew every field's appearance | [0229](DECISIONS/0229-a-form-field-in-a-real-font-has-an-appearance-monstera-draws.md) |
| 2026-10-08 | **A whole page may be read by a service when the person chose these pages for an export** (§3's recognition row). The owner's order, Step 7: a handwritten document becomes Word or Excel for every page without drawing boxes. `ocrPage` may carry `wholePage: true` for a network engine instead of a region — refused for any other combination — and only the handwritten-or-scanned export sends it, after saying what is sent; the host's `engine/snapshotRegion` takes an absent rect as the page's own displayed box. The export walks the pages (one undo step, progress, a Cancel that writes no file) and exports from the text the walk wrote; Excel keeps its table reading and gains the choice, a polled progress count and a cancel flag | ADR-0052 Decision 1's *a network recognition of a whole page is not a value the request type can hold*, and ADR-0118's Tesseract-only recognition before an export | [0202](DECISIONS/0202-a-whole-page-may-be-read-by-a-service-when-the-person-chose-these-pages-for-an-export.md) |
| 2026-10-08 | **A tool's pointer may depend on where it is over the page** (§6, the tool lifecycle). The owner's order, item 5.6: a move pointer inside a selected mark and the right resize arrow on each corner and edge. `ToolController` gains a required `pointer(at, page, transform)`, defaulted in `pointerPath` to the tool's own cursor; the select tool answers it from the hit test a press uses, and the overlay applies it as `data-pointer` without re-rendering | §6's one `cursor` value per tool for the whole page, and a controller whose reads are all parts of a gesture | [0201](DECISIONS/0201-a-tools-pointer-may-depend-on-where-it-is-over-the-page.md) |
| 2026-10-08 | **Commands the person made in one gesture are one undo step** (§4, *the command log is the undo stack*). The owner's order, item 5.4: a whole-document translation is one undo. An entry may join the one before it, only when its caller names the version the previous command produced and the document is still there; undo and redo move over the whole step, and a step of terminal entries is undone by one restore of its first entry's checkpoint. A trim that sheds the front of a step leaves the rest a coherent shorter step | §4's one entry per undo, and ADR-0037's one checkpoint per undone entry, for an entry that joins another | [0200](DECISIONS/0200-commands-the-person-made-in-one-gesture-are-one-undo-step.md) |
| 2026-10-08 | **Backups live in Monstera's own data folder, keyed by the file's canonical path, and nothing is written beside the person's file** (§4, *Save is one pipeline*). The owner's order of the night run, Step 4: a save left `report.pdf.bak` (up to ten) in the person's own folder. The mechanism that places them is one function, `siblingNames`, so where they live is one decision: `<userData>/backups/<digest of the canonical path>/`, with the copy-aside in the same folder so the rotation stays a rename on one volume. The key is the PATH and not the file's identity, which changes at every save (the save renames a temp over the target), the identity kept as a hint to find a file moved outside Monstera. A removal's save, ADR-0139's ledger and the count setting are unchanged; File › *Restore a previous version…* opens one as a copy through channels that carry an opaque id and never a path; existing `.bak` files beside a file are moved only by an offer, once per folder, and only the ones the ledger proves Monstera made | §4's `.bak` written beside the replaced file (`siblingNames`) | [0198](DECISIONS/0198-backups-live-in-monsteras-own-data-folder-keyed-by-the-files-canonical-path-and-nothing-is-written-beside-the-file.md) |
| 2026-10-06 | **A paragraph is the editor's unit, and a reflow keeps each word in its own style** (§3's in-place editing row). Part B Phase 2: the writer diffed typed line `k` against old line `k` and moved an overflow into a new line below it, leaving the paragraph's other lines as they were, in the style of the line's last run. A block's text is now its paragraphs (a soft wrap one space, a hard break a line break), the wire says where the read found soft ends, every character is attributed to the run that wrote it, a paragraph reflows from its first changed line and stops where it comes back into step with the old breaks, and its alignment, indent and spacing are read by relations. **Rejected:** attributes on the line writer; the renderer sending lines for the writer to re-join; a merge pass after the overflow; re-setting the whole paragraph; justifying by word spacing; constants for *the same edge* | ADR-0096 Decision 5's line-by-line diff and wrap; ADR-0142's `text` as lines | [0179](DECISIONS/0179-a-paragraph-is-the-editors-unit-and-a-reflow-keeps-each-word-in-its-own-style.md) |
| 2026-10-06 | **Formatting is marks over a block's words, and a block is moved, resized and added by its own commands** (§3's in-place editing row). Part B Phase 3: an edit said only words, so a bold button, a move and an added box had nowhere to be said. The block wire gains optional `marks` and `paragraphs`, both writers apply marks as pieces, `transformTextBlock` and `insertPageText` are new commands, join and split are edits, and the editor's keys are ordered so nothing typed is lost. **Rejected:** a style per run on the wire; formatting as its own command; moves as per-object commands; scale-only resize; a stored grouping | ADR-0142's wire (words only); ADR-0153's Edit object as the way to move text | [0180](DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md) |
| 2026-10-06 | **Placement and added text ride the block wire** (§3's in-place editing row; corrects ADR-0180 Decisions 5 and 6). Building `transformTextBlock` showed seven routing entries carrying the same wire, a second way into `layOutBlocks`' plan, and two undo steps for one gesture. The block wire gains optional `places` (move, scale, rotate, width) and `inserts` (an added box); neither is a command. **Rejected:** the two commands as first decided | ADR-0180 Decisions 5 and 6 | [0180](DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md) |
| 2026-10-06 | **Right-to-left text is written in drawing order and read back as typed** (§3's in-place editing row). Part B Phase 4: Hebrew and Arabic were refused by a read-back that was right, since a content stream holds glyphs in drawing order and a text page reads a right-to-left object reversed. A right-to-left line is written in drawing order (mirrored brackets, the line's majority direction), PDFium's reading is modelled and turned back into the order typed in the one read, Arabic is set as Presentation Forms, a line is cut by direction and is one object where one face carries all of it, and the editor names turned, slanted and mirrored text apart. **Rejected:** writing the typed order; HarfBuzz glyph ids; reordering runs in the grouping; refusing what cannot be read back exactly | ADR-0173's *the rest of the line keeps the document's font*, for lines with right-to-left letters; ADR-0180's *a block rotated is not edited* (named by kind) | [0181](DECISIONS/0181-right-to-left-text-is-written-in-drawing-order-and-read-back-as-typed.md) |
| 2026-10-06 | **A line of several objects is read and written as one line** (§3's in-place editing row; removes ADR-0181's first stated limit). The owner's R42: a mixed line no one face carries is several objects, which were read back as another string and set in the order typed, so an edit moved their parts. A text page reads a line's objects by position, so the stream cannot carry the order typed; the line is the unit of the reordering. It is read from all its runs' glyphs together in the host (`bidiLine.ts`), objects that run opposite ways are two runs, pieces are found by position, a row that runs both ways is written in the order it is seen with each stretch placed by where the pen ended, and a line is rewritten from its leftmost run. **Rejected:** writing the typed order with seen positions; a per-character sort; a `drawn` field on the wire; keeping the limit | ADR-0181 Decisions 3 and 5 and its first stated limit | [0185](DECISIONS/0185-a-line-of-several-objects-is-read-and-written-as-one-line.md) |
| 2026-10-06 | **Arabic is set as the shaper sets it: the ligature, the marks first, and a plan measured by the drawn forms** (§3's in-place editing row; removes ADR-0181 Decision 4's *not done* clause). The owner's R41: a lam beside an alef is one glyph of the face's own (the width HarfBuzz answers for the pair, to the unit), a letter's marks are drawn before it in the order a shaper answers a right-to-left cluster, and the plan measures the forms drawn with a probe pair set left to right (135 pt planned for a line drawn in 64). A mark in an object of its own is not readable by a text page (measured), so exact mark anchors are a stated limit. **Rejected:** marks as objects at the shaper's offsets; a CID font with our own ToUnicode (a seam of its own); keeping the plan by the letters | ADR-0181 Decision 4's *not done* clause; ADR-0185's limit on the plan's Arabic widths | [0186](DECISIONS/0186-arabic-is-set-as-the-shaper-sets-it-the-ligature-the-marks-first-and-a-plan-measured-by-the-drawn-forms.md) |
| 2026-10-06 | **A scan's edited words are covered where the ink is, with the paper that is there** (§3's in-place editing row; amends ADR-0181 Decision 9). The owner's R44: the cover over a recognised scan's old words was the recogniser's box plus 1.5 pt in one median colour, so ink past the box and a gradient behind a word showed through. It is grown through the ink that touches the box, capped, and filled with a plane fitted to the paper round it: one rectangle on flat paper, a grid of cells on shaded paper, written in page space through the page's own inverse mapping. The picture is never changed. **Rejected:** a larger margin; inpainting; a median per strip | ADR-0181 Decision 9 and its stated limit | [0187](DECISIONS/0187-a-scans-edited-words-are-covered-where-the-ink-is-with-the-paper-that-is-there.md) |
| 2026-10-06 | **A Type 3 page is moved, resized, turned, added to, joined and split by the operator writer** (§3's in-place editing row; amends ADR-0176 Decisions 4 to 6 and ADR-0180's Type 3 limit). The owner's R31: the operator writer refused `places` and `inserts`. A placed or measured block is set again whole under one `cm` composed with the CTM it was drawn under, its unchanged lines carried as their own operators were and its changed lines set as words; an added box is an edit of a run that is not on the page, appended after the `Q`s that close what the page left open; lines only added below a block go after its last object, since a join was otherwise read out of order and refused. **Rejected:** a `cm` per operator; rewriting each `Tm` in place; keeping the refusal | ADR-0176 Decisions 4 to 6; ADR-0180's *a Type 3 page does not move or add text yet* | [0188](DECISIONS/0188-a-type-3-page-is-moved-resized-turned-added-to-joined-and-split-by-the-operator-writer.md) |
| 2026-10-06 | **A protect that applied is not failed by a copy it could not seal; the copy is named** (§3.2's *a protect leaves no plaintext copy*, §5's `document.execute` answer). R14: the seal pass runs after the protect is applied and recorded, so a copy another program holds threw out of the lane and reported the applied protect as failed while the plaintext copy lingered either way. The protect is reported as applied, `document.execute` names the copies it could not seal, and `sealCopy` keeps *could not write* distinct from *already encrypted*. **Rejected:** the false failure; rolling the protect back; swallowing the failure; a seal-debt ledger now | ADR-0171 Decision 8 point 4's *every plaintext copy is replaced* | [0178](DECISIONS/0178-a-protect-that-applied-is-not-failed-by-a-copy-it-could-not-seal.md) |
| 2026-10-06 | **A word a Type 3 page cannot draw is set in the resolver's face or the box, by the MuPDF host** (§3's in-place editing row and engine hosts). Part B Phase 1: the MuPDF host is handed the font folders the PDFium host is, bound through `editFaces.ts`; ADR-0176 Decision 5's order planned by `editPieces.ts`; a face and the box embedded by the one CID-font writer, `cidFont.ts`, split into what it decides and how its dictionaries are written; an added font a fresh page resource; read back like the page's own; the apply answers its boxes. **Rejected:** a new glyph in the page's Type 3 font, MuPDF's `pdf_add_cid_font`, sending the word to PDFium, keeping the refusal | ADR-0174's *only a PDFium apply answers boxes*; ADR-0172 Decision 2's list of the hosts that read fonts | [0177](DECISIONS/0177-a-word-a-type-3-page-cannot-draw-is-set-in-the-resolvers-face-or-the-box-by-the-mupdf-host.md) |
| 2026-10-06 | **A page holding Type 3 text is edited in its own content stream, by MuPDF** (§3's in-place editing row). Part B Phase 1: PDFium's generator writes a Type 3 text object with no font and no text, so every PDFium edit of such a page, whatever line it edits, refuses at its read-back. A new command, `editTextOperators`, routed to MuPDF, chosen by the renderer from a per-page `rewrite` field the reading carries; one kernel module reproduces PDFium's numbering from the bytes (measured on four pages, checked against PDFium's count on every edit); only the edited operators change, the new words a self-contained text object before them; read back before kept. **Rejected:** making the page's Type 3 text regenerable first, patching PDFium, MuPDF's content filter, a pdf-lib splice, choosing the writer in `main`, inserting inside the run's own `BT` | §3's *an in-place edit is PDFium's*, for a page holding Type 3 text | [0176](DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md) |
| 2026-10-06 | **The typing box draws a run in its own font, rebuilt in the host** (§3's in-place editing row). Part B Phase 1, Decision 4 of the owner's approved nine: an embedded sfnt program rebuilt by HarfBuzz in the PDFium host, hinting dropped, capped at 1 MiB, checked character by character against PDFium's glyphs, crossing as bytes on its own read and loaded as a `FontFace` from bytes. The CSP is NOT widened, measured. **Rejected:** widening `font-src`, sending the document's program, building fonts from glyph paths, checking by segment count, offering a font unchecked | the rule on `textBlockStyleSchema` that the page's font never reaches the renderer, in so far as it covered a font the host builds; the two byte crossings ADR-0031 and the raster row named as the only ones | [0175](DECISIONS/0175-the-typing-box-draws-a-run-in-its-own-font-rebuilt-in-the-host.md) |
| 2026-10-06 | **A PDFium apply answers the characters it drew as boxes** (§3's byte-image apply answer; `document.execute`). Part B Phase 1, the owner's Q5: `Applied<'pdfium'>` is `{ image, boxed }`, required; the host's answer caps the list at 64 and counts the rest; the bus and `document.execute` carry it; the boxed-characters dialog names each character and its page. **Rejected:** a query before the edit, a notice outside the answer, keeping the refusal, a general notices field | the byte-image apply answering its image alone (ADR-0047) | [0174](DECISIONS/0174-a-pdfium-apply-answers-the-characters-it-drew-as-boxes.md) |
| 2026-10-05 | **ADR-0173 corrected: no ToUnicode is written after the save** (§3's in-place editing row). Measured before it was built: PDFium's saved ToUnicode is the loaded font's cmap, and `SetText` draws a character past the BMP as code 0. Such a character is set by `FPDFText_SetCharcodes` with the subset's glyph ids; a box is a one-glyph subset whose cmap maps the real character to the box glyph, uniquely named; the read-back is unchanged, a text page answering such a character as two UTF-16 units in two indices (measured). PDFium's save stays the only writer of the bytes, so a password document takes pieces and boxes. **Rejected:** a ToUnicode written after the save | ADR-0173 Decisions 6 to 8 as first written | [0173](DECISIONS/0173-an-edits-word-its-font-cannot-carry-is-its-own-piece-in-the-resolvers-face.md) |
| 2026-10-05 | **An edit's word its font cannot carry is its own piece, in the resolver's face** (§3's in-place editing row). Part B Phase 1, the owner's Q5 and Q6: the word, with the space before it, becomes its own text object placed by measured bounds; one unique subset per face per command; a ToUnicode written by us after the save for every font loaded, for characters past the BMP and the real character under a box; the read-back by code point. Measured on PDFium 155 Linux across PDFium, MuPDF and pdf.js. **Rejected:** the whole-run twin, PDFium's ToUnicode under a box, `/ActualText`, one shared box font, writing through MuPDF | ADR-0097's whole-run twin, for edits | [0173](DECISIONS/0173-an-edits-word-its-font-cannot-carry-is-its-own-piece-in-the-resolvers-face.md) |
| 2026-10-05 | **A credential crosses to a host in the frame, never in a file** (§3.2, §5's host pipe). Stage audit RRRRRRR-1: PDFium's file-routed commands carried the key and a protect's prior carried the earlier passwords, so both reached files the transport writes. The transport lifts every credential-named value out of a file-routed request or answer into the frame and puts it back on the other side, by `CREDENTIAL_NAME`, the rule that already keeps one out of the undo log; the prior names its terms `passwordTerms`. **Rejected:** framing such calls whole, holding the terms in the host, wiping files | ADR-0171's first addendum's *revealed only where a frame is written*, made true | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **One font resolver; open fonts bundled by fingerprint; subsets made in the host** (§3's in-place editing, content composition and Office rows). Part B Phase 1 and the owner's answers Q2 to Q6. Each word goes to the first face that carries all of it: its own font, a sibling, an installed font whose `fsType` allows editing (never *view and print only*), a bundled stand-in from one pinned `google/fonts` commit (9,965,868 bytes, each file by SHA-256, never committed), else a `□` glyph mapped to the character. HarfBuzz's WebAssembly reads and subsets fonts in a host, its subsetter importing nothing; MuPDF's subsetting stays withheld. Measured: PDFium writes same-named fonts as one page resource, so every subset gets a unique `TAG+Name`; pdf.js ignores `/ActualText`, so composers write one CID per glyph and its characters; a drawn box with a hidden twin is dropped by PDFium at a run's end; `bidi-js` passes Unicode's 91,707 conformance cases. `x2t` gets the faces in its folder and keeps its own choice. **Rejected:** fontkit, whole fonts, MuPDF's subsetting, `/ActualText`, `.notdef` as the box, keeping the standard twin, MuPDF's HTML engine for composing, new shim exports, CJK now. **Corrected the same day:** a word no face carries whole is split by grapheme, each to the first face carrying it, so a drawable character is never boxed; the licence bits take the least restrictive, as OpenType says; a subset keeps its copyright and licence records | ADR-0097's twin in a standard font, *WinAnsi only* and *"embedding a system font"* rejected; `composeLayout.ts`' `unencodable-text`; ADR-0128's *"a second shaping library"*, for page text | [0172](DECISIONS/0172-one-font-resolver-open-fonts-bundled-by-fingerprint-subsets-made-in-the-host.md) |
| 2026-10-05 | **A document carrying its own encryption takes an encrypted checkpoint for its protect's undo** (§3.2). Measured while building ADR-0171 Decision 8: a save with new terms installs that encryption in the session, so recording no terms at an undo keeps the new key and the file's own encryption can be restored only from its bytes. The prior is an earlier protect's terms or *unprotected*; a document with its own encryption is not captured, and its checkpoint is encrypted as the file is | §3.2's *"it is invertible, so its undo takes no checkpoint"*, for that one case | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **A protect is invertible, draws, and leaves no plaintext copy; the renderer keeps what was typed** (§3.2, §3a, §4's checkpoints). The owner's yes to ADR-0171 Decisions 7 and 8. The renderer holds the passwords a person typed, per document, in `DocumentStores`, wiped at close. The protect's prior terms are held beside its entry like its command, so undo needs no checkpoint; it refreshes the canonical image; and before it answers, every plaintext copy (the host's snapshot, checkpoints and results, Monstera's backups) is encrypted under its terms and the Recent picture is dropped. Main holds the standing protection, `opensWith` and every key until close, and every reopen of a copy is told the standing, so an older copy is restored as the document it was. Rejected: deleting older checkpoints, re-encrypting already encrypted copies, relying on `encrypt=keep` at a reopen | §3.2's *"What the renderer holds, and how a document protected in this session and its earlier history are kept protected, are the owner's"*; ADR-0171 Decision 8's *protected here keeps today's behaviour* | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **Two statements about replay corrected to what the code does** (§2's reopening paragraph; invariant 18 clause (ii)). The owner's instruction after Phase 0's report. §2 still said nothing replays the log and that replay waited on *"`reapply-intent` and `stored-effect` and only the first exists"*; ADR-0115 built the replay on 2026-09-27 and four modes exist. Clause (ii) said every command is `reapply-intent` and `redo` makes another a compile error; ADR-0051 replaced that guard on 2026-09-11. Found while correcting them: `DocumentService.recycle` still refuses a document with log entries on the ground that nothing replays the log, which is recorded as a finding and not changed here | §2's *"What binds until replay lands"* paragraph; clause (ii)'s *"Every command declared today is `replay: 'reapply-intent'`"* | — (corrections of fact) |
| 2026-10-05 | **A command whose intent carries a password keeps it out of the undo log** (§3a's replay axis, §4's terminal entry). ADR-0171 Decision 3: `setDocumentProtection` is terminal and its entry kept the command whole, both passwords included. A fourth replay mode, `reapply-held-intent`: the entry keeps `command: { kind }` alone and the bus holds the whole command in a table keyed by the entry, in memory, for redo and for a replay past the image. A protect with its passwords taken out is still a valid protect that writes no password, so the entry keeps nothing of it to re-run by mistake. A declarations case requires every credential-named command field to sit on a kind declaring this mode or `stored-result`. Rejected: an optional `recordable` member on the spec | §3a's replay axis, which kept a reproducible command's intent in its entry | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **A byte-image writer's session in main is the bytes and the key that opens them** (§3). One bus serves every document and hands a byte-image writer bytes with no identity, so the PDFium adapter could not know which password opens an image. `ImageSession { bytes, opensWith }`, built by the bus from `ByteImageAccess.opensWith`; `byteImageWire.read` carries the password, PDFium's reads take that shape instead of spelling `from`, the inline-image keeper takes it, and PDFium's open and read-back use it. Rejected: matching an image to its document by object identity, handing the writer the document id, a decrypted image | §3's *hands a byte-image writer the document's bytes* (now bytes and key, still no identity) | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **The password is held in main while the document is open, so every copy stays protected** (§3.2). The owner's answer to CR-DOC-11: keep it in memory while the document is open, never on disk, in a log or the undo log, wiped on close, never to the renderer. Measured: MuPDF's ordinary save of a document opened with either password stays encrypted, before and after an edit, and a decrypting save changes the live session so every later save is plaintext; PDFium refuses with 4 without the password and keeps encryption on its default save; the renderer asks for the password again at every version. One holder in main, `DocumentPasswords`, a `HeldPassword` no serialisation writes; MuPDF gets it on every session open (recycle, renewal, rebuild now reopen), PDFium with every image; a protect's log entry keeps no password, a side table keyed by the entry holds it for redo; no live session is saved decrypted. Put to the owner: what the renderer holds (its PDF.js view needs the password or plaintext bytes, and the password is typed there), and a document protected in this session with its earlier history. Rejected: a password list per version, main re-deriving encryption, holding it in the host | ADR-0055 Decision 3's *main does not keep it* and its rejected *caching the password to make recycle work*; §3.2's *recycle refuses on a document that was unlocked* | [0171](DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) |
| 2026-10-05 | **A PDFium rewrite is saved only when it reads back as edited, and a refusal says which step refused** (§3.2, §5). Part B, Phase 0 of the text-editing rebuild. `FPDFPage_GenerateContent` writes a Type 3 text object with no font and no text, so every PDFium command erased the Type 3 text on the page it rewrote and answered success (measured on PDFium 155.0.8044.0: 60 text objects to 1 on a Chromium print; 3 to 1 for replace, recolour and move on a hand-made page, 3 to 0 for delete), and every other refusal reached the person as *Something went wrong* because the host discarded the cause. Every regenerated page records its text objects as edited and `serialise` reopens and compares before answering bytes; a lost or changed object the edit did not write refuses at step `read-back` and nothing is saved, a write that reads differently is `text-not-writable` naming the characters. Eight step codes name every native refusal with PDFium's error number; a declared failure may carry a declared detail, typed in `@monstera/shared` and schema'd in `@monstera/contract`, never a native library's text. The editor keeps the words on every refusal; a replacement whose new width would move the text after it on its line is refused and writes nothing (the owner's answer the same day, which superseded writing it through the editor's twin and moving the runs; the line is P1 and P2's); an empty replacement deletes, and one that changes nothing makes no version. **Rejected:** per-command touched sets compared before and after, detecting Type 3 up front, writing Type 3 back by hand (Phase 1), composite codes, a second query for the characters, forwarding the cause as text | ADR-0009 §9's 2026-08-19 *a declared failure is a code and nothing else*; ADR-0096 and ADR-0097's read-backs of what was written alone | [0169](DECISIONS/0169-a-pdfium-rewrite-is-saved-only-when-it-reads-back-as-edited.md) |
| 2026-10-05 | **A field is filled where it is on its page** (§3.2's *PDF.js is never a source of truth*). The owner's item 14h: a form was filled only from the Forms panel, and pressing a field on the page did nothing. A form layer over each visible page puts a control over each fillable field's rectangle from `document.formFields`, above the text and link layers and below the drawing overlay. What may be filled, and how, is one function, `fieldFill`, that the page and the panel both render from. At rest the page shows the document's own appearance, which a fill regenerates (measured); a tick box or radio is a press, a text field opens an editor over the field, a choice field opens its options there. A field nobody can fill here has no control on the page. Rejected: PDF.js's form layer and its `annotationStorage`, inputs over every field at all times, a click that opens the panel, controls that decide for themselves | §3.2's rule, which named no way to fill a field on its page | [0168](DECISIONS/0168-a-field-is-filled-where-it-is-on-its-page.md) |
| 2026-10-05 | **A link is shown on its page, and followed when a person asks** (invariant 24; the window policy's route to the browser). The owner's item 14c: a link was invisible on its page, could not be followed, and said nothing once added; the Links panel's web entries had nothing to press, since nothing was a way to ask *for that item*. Each page draws its links, outlined in the Comment section and named under the pointer; a click on a page link goes there, and a click on a web link names the address in a dialog first. `document.openLink` names the link by document, version, page and place, never by address; `main` reads the address in full from the engine host and opens `https:`, `http:` and `mailto:` only. The Links panel takes the same route; an added link says so. Rejected: the renderer passing the address, following without asking, `window.open`, widening the sign-in's HTTPS-only route, outlines at all times | invariant 24's *"until the user asks"*, which named no way to ask for a link; `openInBrowser` as the only route to the browser | [0167](DECISIONS/0167-a-link-is-shown-on-its-page-and-followed-when-a-person-asks.md) |
| 2026-10-05 | **A tool's preview is placed as its commit is** (§6, the controller's `preview`). The owner's item 14d: dragging a selected mark drew a box from the press to the pointer, a marquee, and held it after the release, so the person saw a ghost box and then the mark appearing elsewhere. `preview` is given the page and its transform, as `commit` is, and `ToolPreview` gains several boxes; the select tool's preview of a move or a resize is the placement itself, computed by the function that builds the command, and the overlay's held shape is therefore where the marks went. Not done: the mark's pixels moving, since PDF.js 6.2.108 cannot leave one annotation out of a draw, and lifting pixels would move a highlight's words with it. Rejected: a preview in PDF space converted by the overlay, a transform captured at the gesture's start, a second preview path | §6's `preview(gesture)` and one-shape `ToolPreview` | [0166](DECISIONS/0166-a-tools-preview-is-placed-as-its-commit-is.md) |
| 2026-10-04 | **A note on the 2026-09-11 row, *The download rule is law*, which stands as written.** Its *Not claimed* says Part C8's SSRF guard for **user-supplied** URLs *"is still unwritten"*. That was true on 2026-09-11 and stopped being true on 2026-09-13: `packages/kernel/src/guardedFetch.ts` fetches a URL a person chose through one guard that pins every resolution. The rest of that clause still holds: both forms of the download rule take a compile-time host list, where host-locking is the guard | Nothing; a dated note on a recorded row, which is never edited | [0061](DECISIONS/0061-a-url-a-person-chose-is-fetched-through-one-guard-that-pins-every-resolution.md) |
| 2026-10-04 | **A document past `main`'s memory ceiling is held in a file, and opens** (§4, *Memory is one document; checkpoints are files*). The owner's F row 1: a 1.5 GB scan, or several large files, were refused as `at-capacity` because every image was read into memory at open. ADR-0121's file state, until now used only between a replacement's arrival and its read, is now where an image is held whenever holding it in memory would pass the ceiling with the other resident images, at open and at every replacement; the copy is the filesystem's and never passes through `main`. Measured on 2026-10-04: a warm 64 KiB range from the file 14.0–16.2 µs, from memory 14.6–16.9 µs; a cold read is the disk's and is not measured. `at-capacity` now means the disk is full. Not reached: cloud save-back and upload, DocuSign, signing, which bring a whole image into `main` by design. Rejected: every image in a file, the person's own file read in place, a higher ceiling, a read window | ADR-0121's *"a file-backed canonical image always"* rejection, for the documents that fit in memory no more | [0165](DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md) |
| 2026-10-04 | **A removal's save also renews the host's copy and the Recent picture, and a copy written meanwhile keeps no backup** (§4, *Save is one pipeline*). CR-DOC-11: after a redaction's save, the engine host's snapshot still held the document as opened until it closed, the Recent picture showed page 1 as it was, and *Save a copy* over an existing file wrote a `.bak` of it. The save now opens the sessions again from the file it wrote, before releasing the old ones (a file that opens only with a password keeps the old session and its snapshot until close, since the password is not kept; for a document the save protected, that snapshot is unprotected), deletes and retakes the picture, and a copy written while a removal is pending keeps no backup. A crash's leftover temp is not a copy: the next save writes and renames it. Rejected: deleting the snapshot under a live session, writing into it, retaking without deleting, a second fact for copies | ADR-0139's *"every older copy Monstera made"*, which reached the backups and undo copies only, and `writeDocumentCopy`'s *"leaves the `.bak` a save would leave"* | [0164](DECISIONS/0164-a-removals-save-also-renews-the-hosts-copy-and-the-recent-picture.md) |
| 2026-10-04 | **A command whose effect is its result is redone from that result, and the log keeps no credential** (§3a's replay axis, §4's terminal entry). CR-SEC-19 and CR-DOC-12, one root: `signDocument` declared `stored-effect` and reads nothing, so its stored effect was `undefined`, redo re-ran it and signed again, and the entry kept the command whole, the PKCS#12 bytes and passphrase included. A third mode, `stored-result`: the terminal entry keeps the image the apply produced and `command: { kind }` alone, so the credential has no field to be recorded in and a redo that re-ran it does not compile; redo installs the result as `#install` installs a hosted image, byte for byte. Rejected: emptying the credential in place, moving it into `ApplyRequest`, refusing the redo, re-serialising the session as the result, a third entry kind | §3a's single non-reproducible replay, and the terminal entry that kept every command whole | [0162](DECISIONS/0162-a-command-whose-effect-is-its-result-is-redone-from-that-result.md) |
| 2026-10-04 | **Every export to another format, and Print, take a page range** (§3's print and export row). The owner's answer to cloud-3: *"Every page / Select pages"* on the Word, PowerPoint, Excel and Text exports and on Print. The four channels and `engine/word` take a required `PageSet`, each writer walks only those pages, and layout text runs `pdftotext` once per run of pages; PowerPoint and Text gain a dialog holding the row. On Print the row is where the Windows dialog's own *Pages* starts and that dialog's answer prints, or, past its 64 ranges, its page choice is switched off and the row's pages print. Rejected: optional pages defaulting to everything, the row replacing the system dialog's choice, a setting, splitting the PDF for layout text | ADR-0074 Decision 1, whose system dialog alone chose pages; the four channels, which converted every page | [0161](DECISIONS/0161-every-export-to-another-format-and-print-take-a-page-range.md) |
| 2026-10-04 | **A setting the application writes for itself reports no failed save** (§7's Settings row). CI at 9d16327e: the tips' round, written on opening and every 40 s with no person's action, failed to save under a test client and opened *Preference not saved*, a dialog for a person who changed something, naming a setting they never touched. `background: true` marks such a setting, which must be remembered; its failed save opens nothing, and a person's change in the same document still reports by its own title. Rejected: once per session, silencing every remembered setting, saving the round only at close, and fixing the test client alone | §7's Settings row, which could not say who writes a setting | [0160](DECISIONS/0160-a-setting-the-application-writes-for-itself-reports-no-failed-save.md) |
| 2026-10-04 | **A tip is registered, names its commands, and is shown in the status bar** (§7's registry table and its status bar clause). The owner's items 18a to 18c: well over a hundred tips, every one true of this build, names and keys derived from the command registry, a check that fails when a tip names what no longer exists, a random order that does not repeat and is remembered, and a switch. A tip is neither a command nor a value the bar holds, so nothing in §7 could register one. A tips registry names commands by id; a key tip and a place tip are derived from every command; one tip at a time at the bar's start, after a tool's hint, hidden whole when it does not fit, `aria-hidden` inside the live region. Rejected: sentences written into the bar, only written tips, naming a command in prose, an ellipsis, announcing each tip, an order held in memory only | §7's registry table; the status bar clause's start | [0159](DECISIONS/0159-a-tip-is-registered-names-its-commands-and-is-shown-in-the-status-bar.md) |
| 2026-10-04 | **An opener may reply to a report with new props** (§7's dialog clause). The owner's item 17b: a Check button per provider key in Settings, answered in place with a tick, a reason or the provider's models. The check is main's (`ai.models`, the stored key, CR-SEC-02's address rule), and the answer had no way back into an open dialog: props were fixed while open, and *Import settings…* closes and reopens. `onUpdate` now receives `reply(props)`, validated by the dialog's props schema, delivered only to the dialog that reported, with the body's state kept. Rejected: close and reopen, a client in the body, the answer in a store the body reads, a promise or callback in props, checking with `ai.checkKey` | ADR-0094's one-way `update` | [0158](DECISIONS/0158-an-opener-may-reply-to-a-report-with-new-props.md) |
| 2026-10-04 | **A field whose value runs long takes its row's width** (§7's settings registry). The owner's item 17a: every key and endpoint field measured 168 px, the browser's twenty characters, in rows of 488 to 672 px, so a key showed about a fifth of itself. The `Input` primitive takes `runsLong`, and such a field takes its own line and the row's whole width; a text setting must declare it, a secret implies it. The gallery reads every overflowing field against its row's control column, with a positive control. Rejected: every text field full width, deciding it by id or label, deriving it from `purpose`, a width in characters, keying on `type="password"` | §7's settings row, which listed no such field | [0157](DECISIONS/0157-a-field-whose-value-runs-long-takes-its-rows-width.md) |
| 2026-10-04 | **Spelling is reviewed a word at a time, beside the page** (§10.3's right contextual panel). The owner's item 16a: spell check opened a modal list whose one action was adding a word to the dictionary, and a modal window makes the page inert. The panel gains a third tab; a review walks the pages, and comments and text fields as two settings say, and shows one occurrence at a time, marked on the page through the find highlight, with Ignore, Ignore all, Add to dictionary, Replace and Replace all, each edit through the route that already holds its rules. One occurrence of page text is named by its point on the page (`replaceTextAt`), because the two engines' readings of a page agree on 52.9% of lines. Written into this document after the ADR, which recorded it alone. Rejected: an occurrence index, `editTextBlock` splicing, a seventh document panel, a non-modal dialog | Spell check's modal list; the panel's two tabs | [0156](DECISIONS/0156-spelling-is-reviewed-a-word-at-a-time-beside-the-page.md) |
| 2026-10-04 | **A page that leaves takes every reference to it** (§4's removal paragraph). The owner's 12a follow-up and the local agent's L1: after a delete, bookmarks and links to the deleted page stayed, and went nowhere. Twenty-two kinds of reference were measured to keep a deleted page and its text through a collecting save; one function clears each kind in the same apply, for every command after which a page may be outside the document, and a replaced page's destinations follow its replacement. Written into this document after the ADR, which recorded it alone | ADR-0151's mechanism 3 (*the whole deleted page is an orphan*) and its field pruning; 12b's *a link to a page not taken stays and goes nowhere* | [0155](DECISIONS/0155-a-page-that-leaves-takes-every-reference-to-it.md) |
| 2026-10-04 | **Words are typed on the page, and the page is asked for them** (§6's tool lifecycle). The owner's Group 15: Text box, Typewriter, Callout, the note, a form field's name, a link's address, *Edit comment* and *Reply* collected their words in a centred dialog away from where they go. A tool or command holds `write(request)` beside `ask`; the application draws the one pending request over its page, a block finished by Escape or a click outside, or a line committed by Enter once the dialog's own schema passes. A double-click with no gesture is the controller's `reopen` (default: nothing), which edits a mark's words in place; a waiting tool declares a `hint` the status bar shows, Escape leaving it. Rejected: a fourth `commit` parameter, the overlay drawing the editor, keeping the dialogs beside it, a per-request Escape | ADR-0038's shape for a tool's words; §6's controller members | [0154](DECISIONS/0154-words-are-typed-on-the-page-and-the-page-is-asked-for-them.md) |
| 2026-10-04 | **Edit object is a mode on the page, and a placed picture is one of its objects** (§7's `Placement`). The owner's item 14g: direct editing on the page, no dialog, and a page holding two photos listed only *Text* and *Shape*. Reproduced: a picture placed with *Comment › Image* is a `/Stamp`, and the object walk reads the content stream, which holds no annotation. Edit object becomes a mode in the tool slot, Edit text's shape, with a ribbon menu of four filters; the page list's one `editing` slot becomes a union of the two modes. A stamp the walk calls `pictured` is offered as an object and edited by the annotation commands, page content by PDFium's; the two walks are never joined. One object is selected and survives a move, a resize or a recolour, each measured to keep PDFium's walk; a removal drops it. A fifth context menu, `object`, carries *Properties* and *Delete*. The dialog is removed. Rejected: keeping the dialog, the select tool's shape, listing stamps through `document.pageObjects`, placing pictures as content, a colour submenu | §7's four menu contexts | [0153](DECISIONS/0153-edit-object-is-a-mode-on-the-page-and-a-placed-picture-is-one-of-its-objects.md) |
| 2026-10-04 | **A merge takes several documents in one command** (§8's `sources` axis). The owner's item 13d: several files, in an order the person sets. One `mergeDocument` per file would be N log entries for one intent, and a failure on the third would leave two merged. `CommandSources` gains `'several'`; `ApplyRequest.source` becomes `sources`, a list typed by the axis (none, a one-tuple, a non-empty list), and `engine/apply` carries a list of handles. `mergeDocument` carries `documents`, placed in order from `at`: one document with its pages chosen, or 1 to 32 documents each taken whole, so the worst is bounded by the shape the frame check reads (corrected before building, the same day: a refine over the parts' total was invisible to it). Rejected: N commands, a batch around them, a hidden intermediate document, a count in place of `'one'` | ADR-0040 Decision 4's `'none' \| 'one'`; ADR-0069's `ApplyRequest.source` | [0152](DECISIONS/0152-a-merge-takes-several-documents-in-one-command.md) |
| 2026-10-03 | **Every full save collects, and a deleted page takes its fields with it** (§2's purpose paragraph, §4's removal row). The owner's item 12a: a page delete left the page's form answers in the saved file. Measured: a page delete rewrote `/Kids` only, so `/AcroForm` still named its widgets and their `/P` kept the page reachable; and MuPDF's plain save wrote every object in the cross-reference table, so a deleted page, a deleted field and its answer were all in the file. A page delete now removes its widgets and prunes the tree by `deleteFormFields`' calls, and `'ordinary'` maps to `garbage` as `'removal'` did. Measured against ADR-0045's objection: a collecting save re-encodes a foreign annotation exactly as the plain one does, and costs no more (19.5 to 39.9 ms against 21.7 to 44.7 ms on 400 pages). A removal still keeps no prior revision and no backup; a page delete keeps its backup. Rejected: a page delete declared a removal, a third purpose, deleting objects by number, pruning alone | ADR-0045's *Garbage-collect every save* rejection; §2's and §4's *"an empty option string otherwise"* | [0151](DECISIONS/0151-every-full-save-collects-and-a-deleted-page-takes-its-fields.md) |
| 2026-10-03 | **A typed signature is written as outlines of a bundled face** (§3's annotation-appearance row, its signature clause). The owner's item 3c: about fifteen faces, mostly script, no font program in the document. Fifteen OFL faces from npm; the renderer makes the outline from each face's bytes in lazy chunks, so §9.27 is unchanged, and sends it as an `outlined` mark; the library keeps the name; the kernel fills the path and writes no font. A face's character map decides what it can draw, and a character it cannot is said. Rejected: the host or `main` making the outline, embedding a subset, flattening to lines, keeping the outline in the library, keeping the base-14 faces beside it | the `SIGNATURE_FONTS` base-14 decision; ADR-0133 Decision 1's typed half | [0150](DECISIONS/0150-a-typed-signature-is-written-as-outlines-of-a-bundled-face.md) |
| 2026-10-03 | **A signature is appended, and an edit that would break one is asked before it is made** (§4's save invariants; §3's digital-signatures row). The owner's decision on CR-DOC-07 and CR-NAT-11. Measured: a second signature rewrote the file and the first no longer verified; written by `commit()` uncompressed, the first file is a prefix and both verify. PDFium's saves are full rewrites (`FPDF_SaveAsCopy`, flags 0). A command routed to PDFium, and a removal, breaks a signature, derived in one place from the writer and the purpose; inside the lane, before it runs on a signed document, it answers `breaks-signatures` and nothing changes, and the renderer asks: work on a copy (written where the person chooses, opened, the edit applied there), edit this document, or cancel. Agreed once per open document, so a removal's save does not ask twice. Rejected: PDFium saving incrementally (unmeasured), asking at save, a per-command field, refusing, a copy edited by hand | §4's *"Text edits save incrementally. A full PDFium rewrite corrupts non-embedded font references"*; ADR-0054 Decision 3's whole save for the placeholder; ADR-0127's *the signer keeps its route* | [0149](DECISIONS/0149-a-signature-is-appended-and-an-edit-that-breaks-one-is-asked-first.md) |
| 2026-10-03 | **Signing's parse runs in the MuPDF host; `main` keeps only the key and the byte ranges** (§3's digital-signatures row; §9.17's *"never parses"*). The owner's decision on CR-SEC-16: `signpdf` becomes a hosted writer on the MuPDF host, as pdf-lib did. The host writes the placeholder and the appearance (the picture decoded there) and runs `@signpdf`'s own `SignPdf.sign` with a signer that answers no bytes, which writes the ranges and leaves the hole; `main` takes the file by the one taker, checks the four numbers against the hole in time proportional to the hole, signs the bytes outside it and fills it, by one fill a proof holds byte-identical to `@signpdf`'s. The command crosses without the certificate or the passphrase. Stays in `main`, said so: the PKCS#12 parse, the timestamp reply's parse, and the prepared bytes for one signature, so signing is still not under the 1.5× budget. Rejected: the key in the host, a signing host of its own, `main` scanning for the ranges, trusting them unchecked, patching `@signpdf` | ADR-0121's *What stays in `main`* for signing, and `writerShapes`' `signpdf: 'byte-image'` | [0148](DECISIONS/0148-signings-parse-runs-in-the-mupdf-host-and-main-keeps-only-the-key.md) |
| 2026-10-03 | **A short window folds the rail** (§10.3's left-section-rail clause). Ten rail buttons need 410 px at their content height; at 960 × 516, a 1080p display at 200%, the rail has 274 and v5's `overflow: visible` drew the rest past it. The buttons keep shrinking to their content first; past that the last ones fold into a final *More* at the foot — the foot's commands, then the sections from the end, never the active section — decided from a ruler of one button. Rejected: a scrolling rail, icon-only buttons at a breakpoint, folding by importance, folding the active section | §10.3's one rail form for every height | [ADR-0147](DECISIONS/0147-a-short-window-folds-the-rail.md) |
| 2026-10-03 | **A narrow window keeps the page, and folds the chrome around it** (§10.3's side-panel and menu-bar clauses). The owner's item 1f: at 760 wide the page area was 174 px between two panels and the menu row wanted 834 px. The page area keeps a 416 px floor, what `MINIMUM_WINDOW` leaves it with both panels at their minimums, so only a smaller window makes a side give way (corrected the same day from 440, which made the right panel give way at the minimum window once its minimum was raised to 264 to stop its header clipping its own chevron); the panels narrow first, then the right and the left give way to their handles without writing their open settings, and a panel that gave way opens as a sheet over the page's edge when asked for. `panelPresence.ts` becomes the one writer of both open settings, and the Window toggles tick what is on screen. The menu row's words stay on one line, and after ADR-0113's icon form the last menus fold into a *More*, decided from a ruler of the menus' names. Rejected: panels below their minimums, a row that scrolls sideways, open panels drawn over the page, the window writing the open settings, the side last asked for winning the row, menus on two lines, a CSS breakpoint | ADR-0113 Decision 3's two states | [ADR-0146](DECISIONS/0146-a-narrow-window-keeps-the-page-and-folds-the-chrome.md) |
| 2026-10-03 | **A host's ending counts against one document: the one whose call the host was running** (invariant 18 (i)'s statement of Decision 9a, §5's host pipe). The live review's P3: one document's two failures poisoned another that had done nothing, because every held document was counted and the reset meant to clear the innocent had no caller. Main now sends each engine host one call at a time, a call belongs to the document whose lane made it, and an ending counts against that document alone. Measured cost: a light document's slowest call went from 57–78 ms to 113–133 ms while a 64 MiB document's session was made beside it. | ADR-0023 Decision 9a's *every document that had a call rejected* and its reset-on-success; its rejection of attribution; DDDD-17's open residual | [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md), correction of 2026-10-03 |
| 2026-10-03 | **File › Recent is the menu row's own value control; main keeps ten and says which are there** (§7's `Placement`, §10.3's menu-bar and start-screen clauses). The owner's item N3: main keeps 10, the start screen shows 4, the submenu has *Clear list* and shows a missing file as unavailable, never hidden. Each `document.recent` entry carries `available`, read by `readFileIdentity` — the open's own rule for *absent* — and an absent file is no longer forgotten. A `menu-bar` placement may name `submenu: 'recent'`; the entries are the row's own control and *Clear list* is the registered `document.clear-recent`. Rejected: a command per file, a hand-drawn submenu, a command kind with entries, a renderer copy of the list | `MAX_RECENT_ENTRIES`' four (the owner, 2026-10-01) and the recent list's forget-on-absent (2026-09-03) | [ADR-0143](DECISIONS/0143-file-recent-is-the-menu-rows-own-value-control-and-main-keeps-ten.md) |
| 2026-10-02 | **A text edit carries one list of objects and one text** (§5's host pipe, PDFium's writer). [ADR-0142](DECISIONS/0142-a-text-edit-carries-one-list-of-objects-and-one-text.md) takes ADR-0138's proposed remedy: `replaceTextObject` and `editTextBlock` each carry one list of object indices and one text with where each entry starts, so the worst is a sum (5,767,280 B and 6,553,755 B against the 8 MiB file a PDFium command crosses in) and their channels leave the pinned exceptions. The bounds are a page's runs and text; one fit per edit; `ai.translatePage` answers in the same shape, so a translated paragraph past 4,096 characters is written. |
| 2026-10-02 | **Every command declares how a person learns it worked** (§7, the Commands registry). The owner's review of 0.1.9.0, item E: `UiCommand.feedback` is required — `visible` (drawn where the person is looking), `toast` (through `confirmWritten`, `confirmDone` or `confirmCopied`), `dialog` (a result dialog's content) or `none` with a written reason — so a command declaring nothing is a compile error, and the registry refuses an empty reason. It names the route a person waits on, and success only. The manual checklist names each command's. Rejected: a scan for confirmations near writes, an optional field under a lint rule, inferring it from placements, a fifth kind for a dialog that opens | §7's Commands entry, which asked nothing about feedback | [0141](DECISIONS/0141-every-command-declares-how-a-person-learns-it-worked.md) |
| 2026-10-02 | **The ground has no lights; the grain stays** (§10.2). The owner's review of 0.1.9.0: no glow anywhere, in every theme, and the window's grain kept. The four radial glows over the ground, the page area's two lights, the start screen's wash and dark's halo round a page go, with their tokens. The surfaces' linear tints stay and keep following the accent. The *Background glow* setting goes, because the only thing left for it to switch off was the grain. | §10.2's *"Every glow and tint … *Background glow*, on by default, turns the glows and grain off"*, and ADR-0114's setting | [ADR-0140](DECISIONS/0140-the-ground-has-no-lights.md) |
| 2026-10-02 | **A removal's save deletes the backups Monstera made, and the removal is the document's fact** (§4, *Save is one pipeline*). The owner's review of 0.1.9.0 found a `.bak` beside a redacted file. Measured: the save's backup decision read a mark on the engine session, and a restore, an adopt or a host restart rebuilds the session without it, so the next save backed up the unredacted file and listed nothing. An earlier ordinary save's `.bak` also survived whenever nobody was asked (autosave) or the person kept it. The fact now lives on the document in main. A removal's save deletes, unasked, the backups main's ledger shows it made, plus the undo copies, and names any file with a backup's name that it did not make. | the 2026-10-01 row's *"named to the person … deleted only on their confirmation"*, and *"the writer's one answer about the next save … says which"* | [ADR-0139](DECISIONS/0139-a-removals-save-deletes-the-backups-monstera-made.md) |
| 2026-10-02 | **A command whose intent can outgrow a frame crosses in a file** (§5's host pipe). Read on the side the JSON is parsed against, with every command object closed and a `DocId` bounded at 64 characters, MuPDF's 35 kinds fit the frame (largest 247,050 B at worst). `createFormField` (202 MB at worst), the pdf-lib channel's pre-read (an OCR page's recognition, an outline) and PDFium's two text edits do not, so a large enough recognition or outline is refused as too large (the schema's figure; no real page was run to it). `engine/applyPdfLib` and PDFium's `engine/apply` and `engine/capture` take their params by ADR-0125's file route; the route is declared per engine. `createFormField` carries many simple fields or one of any kind. A file-requested channel must fit the 8 MiB ceiling at worst; `engine/invert` and the pre-read are bounded by the answers that brought them, and PDFium's two edits stay open. Rejected: forcing strict in the check, raising the frame, a file for every command, a size threshold, lowering field bounds | ADR-0125's addenda: one file-requested channel, and five command channels pinned in the frame | [0138](DECISIONS/0138-a-command-whose-intent-can-outgrow-a-frame-crosses-in-a-file.md) |
| 2026-10-02 | **A secondary ribbon tool is drawn in the row when there is room** (§7's `Placement`, ADR-0098's correction). The owner's answer of 2 October: secondaries go on the row when there is room and under *More* only when there is not. A group's row is its primaries, then its secondaries, and the width fold takes buttons from the end, so every secondary folds before any primary and a window wide enough for the group draws no *More*. Rejected: secondaries interleaved by `order` (a narrowing row would lose a tool from its middle), a breakpoint, a setting | ADR-0098 Decision 1's *in its group's More at every width* | [0098](DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md) |
| 2026-10-02 | **A signature's mark is drawn by one module, for the signing writer and for MuPDF alike** (§3's annotation-appearance and digital-signature rows). The owner chose route B for the plain *Signature*: `signatureDrawing.ts`, importing neither engine, answers a mark's content stream, the resources it names and the matrix that keeps it upright; the signing writer wraps it as the widget's appearance and MuPDF as a `/Stamp`'s. Two MuPDF commands, `placeSignatureMark` (typed or drawn) and `placeSignaturePicture` (bytes, as `placeImage`'s), undone by checkpoint. Main resolves the look through the function *Sign with certificate* uses and keeps it after placing, a picked picture included. Placed by a click at a default size, then moved and resized as any mark, with the corners now drawn. Rejected: a PNG drawn in the renderer (route A), pdf-lib writing the stamp, FreeText and Ink, one command with optional bytes | §3's two rows, which named no drawing of a signature's mark | [0133](DECISIONS/0133-a-signatures-mark-is-drawn-once-for-both-writers.md) |
| 2026-10-02 | **The package has no size target** (§8, packaging). The owner accepted the MSIX's size on 2026-10-01 and said growth is fine. Every package has been more than twice the founding figure — 362,516,791 bytes for 0.1.8.0 — and the packager printed *OVER* on every build. The target is withdrawn rather than resized, and the packager reports the size alone: no comparison, no verdict. Choices that cited the target (the fast OCR models, the glyphless-font graft) are not reopened by this | `BUILD-PROMPT.md`:806-811, *"Target installer: < 150 MB … resized only via ADR"* | [ADR-0136](DECISIONS/0136-the-package-has-no-size-target.md) |
| 2026-10-02 | **The title bar carries a light and dark switch** (§10.3's title-bar clause). The owner's list (2 October, item 6A) adds one icon button to the title bar showing what a click switches to; from *System* it picks the opposite of what is showing. It is the bar's own control, as the layout switcher is: its face is a value, and it runs *View › Theme*'s `view.theme-light` or `view.theme-dark`, writing nothing itself. Under Windows high contrast it is disabled, still focusable, with a tooltip saying why. Rejected: reviving the `title-bar` placement (one face per command, and this face is a value), one toggling command (its title could not name the outcome), a three-way control in the bar (that is the Settings row), the bar writing the setting (B3) | §10.3's title bar of three things | [0132](DECISIONS/0132-the-title-bar-carries-a-light-and-dark-switch.md) |
| 2026-10-01 | **The provider picker beside Send names the provider; the pane carries no consent line** (§8, *What reaches an AI provider*). The owner's decision: remove the *Asking about* line that named the scope and the provider before Send. Content still reaches a provider only when the person presses Send, and the picker beside Send shows which provider before anything goes, so the naming the founding clause asks for is the picker's and the consent is the press. Rejects keeping the line (the owner's call), and moving it to a confirmation step (a second action for every question) | `BUILD-PROMPT.md` :593-594, *"the consent copy in the assistant panel says which provider receives it"*, as ADR-0088 Decision 3 read it (*"The Asking about line names the scope and the provider before a person presses Send"*) | [0088](DECISIONS/0088-an-ask-about-a-document-carries-a-bounded-window-read-in-main.md) (correction 2026-10-01) |
| 2026-10-01 | **A document's size never refuses an action** (§3.2). The owner's rule: Monstera works as two widely used PDF editors do, and a person is never told an action cannot be done because of their document. Three caps did: 8,192 text runs a page (a page drawn one glyph per object cannot be edited), 4,096 form fields listed, and 4,096 outline entries cut in silence. **The PDFium host joins** consecutive same-style text objects that abut on one baseline into one run, named by its first object, and the same function expands a named run when an edit applies, so command shapes do not change. **A document-wide list crosses in parts**, each part bounded per invariant 11. **A count bound on a document's content is a hostile-host bound** derived from the 8 MiB answer ceiling over the smallest item. Rejected: raising the caps (the renderer's 512 becomes the wall one hop on), ranges in commands (every command, prior and undo changes shape), joining in `main` (a second join, B3a), one larger list bound, an event stream, a cursor held in `main`. | §3.2's *"the host answers the engine's facts"* for the one join, and §2's lists answered whole up to a guessed count | [ADR-0130](DECISIONS/0130-a-documents-size-never-refuses-an-action.md) |
| 2026-10-01 | **`mupdf-host`'s baseline is derived: 100 MB** (§9.17). 128 MB sat ~38 MB above the host's fixed cost, so it caught only a regression that large, and the one this role now exists to catch is the WASM engine coming back, which 128 misses. Measured on CI on the native engine: the real host 78.43–81.51 MB over 17 runs (the shim job's `__MONSTERA_PEAK__` annotations, 2026-09-30 → 10-01; two clusters about 3 MB apart, as before); the WASM engine's return +23.8–24.0 MB here, and CI's own last two WASM runs 109.07–109.67 MB. The window is CI's highest native reading to the native minimum plus the regression, 81.51 → 102.2 MB; 100 is inside it, and `perf:gate`'s two host roles read 64.9–83.2 MB here, where the runner reads lower. Rejected: a smaller number at the window's floor, which a 3 MB cluster jump would breach on correct code; leaving 128, which fails ADR-0025's own test. | §9.17's `mupdf-host = 3 GB, base 128 MB` | [ADR-0025](DECISIONS/0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md) |
| 2026-10-01 | **A removal's save writes no `.bak`** (§4, *Save is one pipeline*). Stated after the build, not before it, and that is the finding: item 6 of the 29 September list (`5c19c062`) made a removal's save keep no backup, because a `.bak` of the file a redaction replaces holds what it removed, and left §4 naming `.bak` as a step of every save. Found by the stage audit of `ba129226..4a93218f` (ZZZZZZ-1). The pipeline is still one pipeline; its backup step is now an argument the save's purpose decides, as its mode already was. | §4's *"atomic write (temp, fsync, rename, `.bak`, …)"* for every save | [ADR-0008](DECISIONS/0008-save-mode-is-determined-by-purpose.md) |
| 2026-10-01 | **An open document's view lives until it closes; a background tab is kept, hidden** (§6). The owner's review of 0.1.6.0: a tab switch built up in three stages, because only the active document's page area was mounted and every switch re-parsed the other — against §6's own *nothing is re-parsed*. Every open document now has a layer; the one on show is in flow, the others are laid out under `visibility: hidden` with `inert`, render the same component so a switch changes props only, and share every layout-deciding prop so nothing re-fits. Cost estimated, not measured; §9.17's renderer budget stays provisional, and a cap on kept layers is the stated follow-up if a measurement breaks it. Rejected: a last-frame bitmap (still re-parses; no way to capture the DOM), a cached parser with a remounted page area (keeps every other stage), a cap now (no measurement behind it) | `App.tsx`'s *"Only the active view is mounted, and that is a BUDGET decision"*, an implementation decision rather than a founding clause; §6's *"State is per document"* paragraph is extended, not replaced | [0129](DECISIONS/0129-an-open-documents-view-lives-until-it-closes.md) |
| 2026-10-01 | **The shim carries MuPDF's layout engine; every HTML-family document handler stays off** (§3's annotation-appearance row). The owner's list (29 September, night, item 5): Hebrew and Arabic in the text box, callout and typed text. Measured: the native engine drew them as bytes in Helvetica, because `config.h` turns `FZ_ENABLE_HTML_ENGINE` off when every HTML-family handler is off, which ADR-0016 did for another reason. Defined on, with the handlers still off: Noto Hebrew and Noto Naskh Arabic, right to left, Arabic joined, read back in logical order by pdf.js after MuPDF's bake, with nothing read before it as the control. SVG and FB2 parser code is linked again, unregistered and refused at recognition. A document's own rich text is now laid out in the engine host. Rejected: bidi and shaping of ours; a handler turned back on; pdf-lib with an embedded font; waiting | ADR-0016's measured absence of SVG and FB2 code | [0128](DECISIONS/0128-the-shim-carries-mupdfs-layout-engine.md) |
| 2026-10-01 | **The Word export carries pictures and is composed in the MuPDF host** (§3's *PDF → Word* row). The owner's list (29 September, night, item 4): pictures inline in reading order when the text reflows, at their box in the exact layout, none in text mode, composed in the engine host as ADR-0072's Decision 2 said. The host writes the package into the session's output directory and `main` moves it, never reading it. Measured on the native engine: segmentation puts every picture inside a structure block, which MuPDF's walk does not enter (0 of 2 found; a flat `preserve-images` read finds 2 of 2 with boxes equal to the shared read's), and a picture drawn as `pdf_show_image` draws it keeps its soft mask and its page rotation. Rejected: composing in `main` with each picture crossing as a file; a glue export for a structure block's children; rendering the page region; holding or spilling pictures until the text is written | ADR-0072's correction of 2026-09-17, for Word only | [0072](DECISIONS/0072-office-open-xml-exports-are-written-by-this-build-over-fflate.md) |
| 2026-09-30 | **Undo's pair crosses in files: a capture's prior as an answer, and the same prior as `engine/invert`'s request** (§5). Measured with the kernel's own capture: rotating every page of 10,000 pages captures 398,937 B, 1.5× the frame, at about 40 B a page against the intent's 5. It crosses at about 6,580 pages, inside the 20,000-page range the frame constant allows for. Both hosts' captures are file-answered. `engine/invert`'s params are written into the session's snapshot directory, which the host may only read (ADR-0044's door). The request names the session, file and size; the host reads under the 8 MiB ceiling, requires the same session, and dispatches through the same `wrapHandler`. **Rejected:** a compact prior encoding (crop and resize priors differ per page); refusing a capture above a page count. | The row below, which routed answers only | [0125](DECISIONS/0125-an-answer-that-grows-with-the-document-crosses-in-a-file.md) addendum |
| 2026-09-30 | **An engine host's answer that grows with the document crosses in a file** (§5). Measured on the owner's install of 0.1.5.0: the PDFium host ended on `engine/text-runs` answering 663,815 bytes against the 262,144-byte frame. The document draws each glyph as its own object, at 266 bytes a run. The class is 18 of 45 host channels whose schemas admit more than a frame; measured over it are text-runs and page-objects on the owner's file, form-fields on a generated 3,000-field form and destinations on a 10,000-entry outline, the last two on the host that holds the document. Every channel now declares its route. An answer bounded by its shape stays in the frame, checked from its schema at worst case by `check:hostanswers`. Any other answer is written to the granted output directory, and the frame carries its byte count. Main validates the file with `boundary.ts`' envelope parse under an 8 MiB ceiling, derived from the count caps times measured item sizes. **Rejected:** raising the frame; chunking; compacting the payload (it moves the bound); a generic spill by size; truncating the editor's reads. | §5's host pipe, which carried every answer in a frame; extends ADR-0044's route for a raster | [0125](DECISIONS/0125-an-answer-that-grows-with-the-document-crosses-in-a-file.md) |
| 2026-09-30 | **Route D's package root comes from the redirection filter's own answer** (§5, invariant 25). The row below was measured from a plain process. Inside the identity, where `main` runs, `DeriveAppContainerSidFromAppContainerName(<family>)` answers `S_OK` with a null SID, which the built layout's refusal found. The root is now two levels above `SHGetKnownFolderPath(FOLDERID_RoamingAppData, KF_FLAG_RETURN_FILTER_REDIRECTION_TARGET)`, accepted only when it ends `<family>\LocalCache\Roaming`. Measured inside the identity while a same-named real folder existed. Control: outside the identity it answers the plain path, which is refused. | The row below, the same day | [0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 17's correction to the amendment |
| 2026-09-30 | **Route D's package root comes from Windows, not from `userData`** (§5, invariant 25). Resolving the final path of `userData` answers where that name resolves today: once a same-named folder exists in the real `%APPDATA%`, the package's merged view resolves there, measured when the built layout's check refused every host. The root is now the parent of `GetAppContainerFolderPath`'s answer for the SID Windows derives from the package family name. Control: a family that is not installed is answered *not found*. **Rejected:** assembling `%LOCALAPPDATA%\Packages\<family>` (a second opinion about Windows' layout), and deleting the real folder (fixes one machine). | Decision 17 point 3, earlier the same day | [0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 17's amendment |
| 2026-09-30 | **Route D: in an installed build, main locks the package's data folders and the host keeps the package's reach** (§5, invariant 25). The owner's decision. Measured in 0.1.1.0's identity: a protected DACL granting only the user, SYSTEM and Administrators refuses the host (control: a sibling still inheriting the package ACE opens) while main reads and writes; the install root still opens; a re-registration did not restore the ACE. The host could also write to `LocalState`, `RoamingState` and `TempState`, so all five package data folders are locked, at every start before any host, and a startup check refuses to create a host while one is not locked. | The 2026-09-30 correction's open route | [0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 17 |
| 2026-09-30 | **The native MuPDF adapter is MuPDF's own binding, compiled native** (§3, §9.17). The owner's list (29 September, night, item 2). The kernel's 140 MuPDF members (`proof:enginesurface`, 33 importers, 11 loading) are the object model of MuPDF's own `platform/wasm/lib/mupdf.ts`, written over the 319 flat-C exports of `mupdf.c` in the same tree. That C is compiled into `monstera_mupdf`, with a generated `setjmp` wrapper per export so MuPDF's unwind ends inside the DLL; the object model is carried in `mupdfRaw.ts` with memory reached through shim accessors; the callbacks into JavaScript are hand-typed adapters around one registered callback. Built on both platforms; the npm package leaves the shipped tree when nothing imports it. **Rejected:** a hand-written shim per member, keeping WASM, a macro-only `emscripten.h`, C++ exceptions, heap-view proxies. | Nothing: §3's reach decision of 2026-09-08 is what this builds | [0124](DECISIONS/0124-mupdfs-own-bindings-compiled-native-are-the-shims-abi.md) |
| 2026-09-30 | **Correction: in a Store install the host starts and is not contained** (§5, invariant 25). The owner's install of 0.1.1.0 refused every document at the startup check. Measured inside the package: a packaged `main` mints the host's moniker as a child container of the package, whose token carries the package's capability SID — the install root and the whole data folder, which a deny ACE does not take back. The 2026-09-09 paragraph's *"dies before its first line"* is withdrawn; P1's retirement stands. | this document's 2026-09-09 amendment of §5 | [0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) |
| 2026-09-29 | **The MSIX is assembled here and packed by the Windows SDK's MakeAppx** (§8). The owner's list (28 September, item 14). A packaging script, `packageMsix.mjs`, builds ADR-0122's layout from the provisioned runtime, the application's build, npm's production tree and the pinned components, and refuses a package in which a shipped import does not resolve; `makeappx.exe` and `makepri.exe` from the installed SDK pack it, and nothing is downloaded. Two flavours: `test`, whose Publisher carries the unsigned-install OID, and `store`, which refuses it. A version is four parts with the fourth 0 and is never reused. A packaged build reports its install channel as `store` | [ADR-0004](DECISIONS/0004-toolchain-versions.md)'s `electron-builder` 26.15.3 pin, never installed | [0123](DECISIONS/0123-the-msix-is-assembled-here-and-packed-by-the-sdks-makeappx.md) |
| 2026-09-29 | **Native components: one resolver, a pinned manifest, status and verify — nothing downloaded** (§8). The owner's list (28 September, item 12). Packaged components live read-only under `resources/native/<component>/` with a manifest generated from the provisioning pins; one shell resolver answers every path (packaged folder or the launcher's variables); `entry.ts` alone reads `process.resourcesPath`, and `no-install-root-writes` confines that name there as it confines `getPath`. A **Components** dialog shows each component's version and state and re-hashes on *Verify*. The founding record's *download* half is withdrawn: a Store package's folder is read-only, a fetched component would sit outside what the manifest covers, and the OCR models are bundled | `BUILD-PROMPT.md`:519's *native-binaries manager (status, verify, **download**)*, :403-404's *resolved from `app.asar.unpacked` when packaged* and :801's *native binaries in `app.asar.unpacked`* | [0122](DECISIONS/0122-native-components-one-resolver-a-pinned-manifest-status-and-verify.md) |
| 2026-09-29 | **`main` never holds two images** (§4, §3's content-composition row, §9.17 unchanged). The owner's list (28 September, item 4): measure, and decide if over 1.5×. `roleMainByteImage.mjs` — the real service, bus and pdf-lib writer, one watermark on the 199.4 MB fixture — read a peak of **4.0–5.0×** and **2.00×** held afterwards, every figure agreeing with the service's own count. Three causes: a checkpoint is a whole image in memory; the old and new images are co-resident at every replacement; pdf-lib parses the document in `main`. So checkpoints are files made from what the host writes, a new image arrives as a file and replaces the old one without both being held, and a byte-image apply runs in the engine host beside its session. Signing stays in `main` for key custody, not decided here. Rejected: a checkpoint cap in memory, pdf-lib in the compose host, a file-backed image always, a larger budget | §4's *"one document plus a few checkpoints"*; the 2026-09-04 amendment's placement of the pdf-lib writer in `main`; ADR-0021's deferred spill | [0121](DECISIONS/0121-main-never-holds-two-images.md) |
| 2026-09-29 | **Office import is ONLYOFFICE's x2t, contained** (§3's *Office document → PDF* row). The owner's list (28 September, item 8): measure first, stop if it fails. It did not fail — `x2t` from Document Builder v9.4.0 (the owner's choice of archive, SHA-256 checked against the release API) converted `.docx`, `.xlsx` and `.pptx` inside the AppContainer with only its tree and a session pair, identical to the uncontained control, and wrote nothing with the tree's grant removed. Fonts are ONLYOFFICE's bundled set with a cache generated from them alone (`--fonts-system=false`); licences AGPL-3.0 and SIL OFL. Rejected: LibreOffice (ADR-0092's pipe), Desktop Editors' 598 MB archive, Document Builder's scripting (it marks unlicensed output), a cache over the machine's fonts, an online converter | ADR-0092's deferral of `BUILD-PROMPT.md`:494's Office import | [0120](DECISIONS/0120-office-import-is-onlyoffices-x2t-contained.md) |
| 2026-09-29 | **Google's Picker is part of the sign-in** (§8, Network; ADR-0091 Decision 7). Google's desktop Picker (their guide, updated 2026-09-14) is the OAuth authorization request with `trigger_onepick=true`, and the redirect returns the chosen file's id beside the code — so *Choose a file in Google Drive…* is ADR-0059's loopback sign-in with two parameters more, the loopback hands back the parameters its caller names, and the file opens as a working copy. No API key, no project number, no Google script, no page; `drive.file` alone. The owner chose it over the web Picker on 2026-09-29. Rejected: the web Picker on a loopback page, a wider Drive scope | ADR-0091 Decision 7's *"needs an API key and a web page of Google's script; it is not built"* | [0091](DECISIONS/0091-cloud-storage-a-declared-provider-a-build-configured-client-and-a-working-copy.md), corrected 2026-09-29 |
| 2026-09-28 | **A detailed log records each request by its name, outcome and time** (§8, Observability). The founding record's Part F lists *log verbosity* (`BUILD-PROMPT.md`:629). `advanced.log-detail` is *Problems* (today's log, the default) or *Detailed*, which adds one line per renderer request — channel, outcome, `main`'s milliseconds, and for `document.execute` the command's kind — applied once to the handler map the composition root builds (placed at `registerContractHandlers` first, and moved the same day because that put an argument into the digested picker probe), and never a parameter, name, path or text. `document.readRange` is excluded: its count follows the bytes PDF.js reads, not anything a person did. Same file, same write, same cap; read at start and on every settings save. Rejected: redacted parameters, a line per feature, library level names, a separate file | §8's single always-on log with no level | [0119](DECISIONS/0119-a-detailed-log-records-each-request-by-name-outcome-and-time.md) |
| 2026-09-28 | **Recognition on export is a setting, applied as the searchable export applies it.** The founding record's Part F lists *auto-OCR scanned pages on export* (`BUILD-PROMPT.md`:619-620), and ADR-0073 had rejected recognising inside an export as a silent mutation of the open document. A setting a person turns on, off by default, is not silent: while it is on, the plain text, layout text, Word and PDF/A exports first run the searchable export's walk over the image-only pages — on the open document, undoable page by page, reported when anything was recognised — and a cancelled walk writes no file. Not PowerPoint or page images, whose output is a picture, nor Excel, where ADR-0073 point 5 measured a recognised layer reaching the table read as an unruled table. Rejected: into the exported copy only (the open *which bytes win* B4, answered underneath a setting), on by default, every export, asking each time | ADR-0073's rejected *"Recognising image-only pages automatically inside the export"*, for these exports while the setting is on | [0118](DECISIONS/0118-recognition-on-export-is-a-setting-applied-as-the-searchable-export-applies-it.md) |
| 2026-09-28 | **A set of an enum's members is a settings schema kind** (§7's settings registry, ADR-0056 Decisions 2 and 3). The owner's afternoon list (28 September, item 2): Part F's *OCR default language(s)* is a set of the contract's language enum, read together by Tesseract, and Decision 3 excluded every array by kind. Its reason reached open arrays of words and not a closed set of members, so a set of an enum's members is drawn as a box per member, each disabled where the schema would refuse the result; the personal dictionary stays excluded. Rejected: one language in Settings with the rest in the OCR dialog, a text field for `eng+deu`, a declared control | ADR-0056 Decision 3's exclusion of every array | [0056](DECISIONS/0056-the-settings-dialog-derives-a-control-from-a-schema-and-a-secret-is-write-only.md), corrected 2026-09-28 |
| 2026-09-28 | **An AI model is chosen per provider, from the list the provider answers** (§7's settings registry, ADR-0056 Decision 2). The owner's list (27 September, item 8): Part F's provider and model, and the Claude recogniser's model constant removed. A model's choices come from a query, and the recogniser needs Anthropic's whatever the Assistant is on — so `ai.provider` is an enum, `ai.models` one id per provider, and a declared `ai-models` control lists the fetched models, disabled (never dropped) for no vision where the choice reads images; `defaultModel` in the contract is the one rule for the unchosen case. Rejected: the model in the Assistant only, one `ai.model` string, a text field, dropping models without vision, a fallback id in the recogniser | ADR-0056 Decision 2's closed list of controls; ADR-0081's D6 constant | [0117](DECISIONS/0117-an-ai-model-is-chosen-per-provider-from-the-fetched-list.md) |
| 2026-09-27 | **A text setting may name its input purpose** (§7's settings registry). The owner's list (27 September, item 12): *Your name for comments* asks for the user's own name, and WCAG 1.3.5 asks that such a field say so from HTML's autofill list. The dialog derives every control from the registry, so the purpose is a closed optional field on the setting, `name` or `email`, carried to the field's `autocomplete`. Rejected: deciding it in the dialog by id, a free string, the whole HTML list | §7's settings row, which listed no such field | [0116](DECISIONS/0116-a-text-setting-may-name-its-input-purpose.md) |
| 2026-09-27 | **A rebuilt session replays what the canonical image does not hold** (invariant 18 clause (ii), §4's log). The owner's list (27 September, item 10): after a host death the rebuild reopened from the canonical image, which since ADR-0084 no `'view-model'` or `'nothing-drawn'` command reaches, so rotations and protection since the last refresh were dropped while the log said applied. The log now records how many applied entries the image includes, moved with the log's own trims and never ahead of the cursor — an undo below it refreshes the image, and a trim never sheds an entry the image lacks; the replay runs in the document's lane as the rebuild's second half; a failed replay is clause (i). Rejected: refreshing the image after every command (ADR-0032's 2.00×), a base kept beside the log, replaying backwards, replaying outside the lane | Invariant 18 (ii)'s *"what is chosen here is the mechanism, not the schedule"* | [0115](DECISIONS/0115-a-rebuilt-session-replays-what-the-image-does-not-hold.md) |
| 2026-09-27 | **The ground's light follows the accent, computed from its hue at the point of use** (§10.2). The owner's list (27 September, item 6): the glows and tints were fixed greens under any accent. Each is now the design's value turned by the accent's OKLCH hue and scaled by its chroma, lightness and alpha kept, in one `@monstera/shared` function that `applyAccent` and `check:tokencontrast` both call — so the default accent is the design exactly, and the check sweeps every hue and several chroma scales rather than sampling accents. *Background glow* (on by default) turns the glows and grain off. Rejected: CSS relative colour, which the check cannot read; taking lightness from the accent, which makes the family the whole colour space; tinting only the start screen | §10.2's `glow` and `tint` as stored values only | [0114](DECISIONS/0114-the-grounds-light-follows-the-accent.md) |
| 2026-09-27 | **The application's own commands sit at the centre of the menu row, in their own colours** (§7's `Placement`, §10.3's menu-bar and title-bar clauses). The owner's list (27 September, item 2) moves Donate and Rate Us from the tab row to the menu row, centred, so the tab row keeps its width for many open PDFs; Donate warm gold with dark text, Rate Us soft violet and quieter, neither following the accent. The placement is renamed `menu-bar-commands` and its `emphasis` becomes `tone: 'gold' \| 'violet' \| 'plain'` (the third for the dormant *Update available*), still on the placement. Centred while it fits, else just after the last menu, a drag track always kept, and the buttons draw as icons alone when even that cannot hold them — measured by the row, not a breakpoint. Rejected: drawing a `title-bar` placement in the menu bar, a CSS breakpoint, colours from the accent, hiding them when narrow | ADR-0095 as to where the buttons are drawn and how they look | [0113](DECISIONS/0113-the-applications-own-commands-sit-at-the-centre-of-the-menu-row.md) |
| 2026-09-27 | **The Help centre is bundled articles in one dialog, and F1 opens the one for where you are** (§10.3's start screen footer). The owner's list (item 9) names F1 for help, against §10.3's *"Press F1 for keyboard shortcuts"*; the later instruction wins and the shortcuts move to Ctrl+/. Articles are Markdown files in the renderer bundle, parsed by this project into elements (no HTML), checked against the registry and the catalogue; *Show me* rings the real control by its command. Screenshots owed. Rejected: a web help site, HTML rendering, keeping F1 for the shortcuts | §10.3's footer line; `BUILD-PROMPT.md` D12's *"keyboard shortcut reference (F1)"* as to which key | [0112](DECISIONS/0112-the-help-centre-is-bundled-articles-and-f1-opens-the-one-for-where-you-are.md) |
| 2026-09-27 | **A key a person chose is a setting, applied before the registry is built** (§7's `UiCommand.shortcut` and the shortcut map). The founding record's Part F asks for a shortcut editor that rebinds any registry command with conflict detection (`BUILD-PROMPT.md`:625), and a person's choice is a second writer of `shortcut`. The choice is the setting `keyboard.shortcuts`, applied to the commands before the registry is built so every projection reads one field; it is validated where it is made and never at render; a command may declare further chords (`alsoShortcuts`); chords are spelt from the key's position for letters and digits, the plus key is `Plus`, and the document dispatcher does nothing behind a modal dialog. Rejected: a keymap file, validation at render, chords stored per surface, rebinding the keys outside the registry | — (the founding record asked for it; nothing it said is superseded) | [0111](DECISIONS/0111-a-key-a-person-chose-is-a-setting-applied-before-the-registry-is-built.md) |
| 2026-09-26 | **A crash report is written here, on by default, and sent only by the person** (§8, Observability). The owner's decision of 2026-09-26: `crashReporter` keeps reports on this computer, is on unless Settings › Privacy turns it off, and the next start offers to share a report through the Share sheet with the address shown and a warning that it can hold document fragments. The consent prompt the founding record asked for protected an upload; with nothing uploaded, what needs the person's choice is the sending, and that is asked every time. | `BUILD-PROMPT.md` C8 (:392-394), *"`crashReporter` opt-in, off by default, consent prompt on first run"* | [ADR-0109](DECISIONS/0109-a-crash-report-is-written-here-and-sent-only-by-the-person.md) |
| 2026-09-26 | **A command may say it is on, and every ribbon command's menu is a registration rule** (§7's `UiCommand`, ADR-0107's Decision 3). View's themes and layouts are one choice among several and the panels are on or off; a menu that could not mark the current one hides the state it offers to change. `checked?(ctx)` beside `when`, drawn as a checkable item. Decision 3 moves from a set-equality case to `CommandRegistry`, which refuses a command whose only ribbon placements are in Home without a `menu-bar` placement. **Rejected:** a `checked` field on the menu-bar placement (a fact about the command in every surface); the menu reading the setting a command writes | §7's `UiCommand` fields; ADR-0107's *asserted as set equality* | [0107](DECISIONS/0107-the-menu-bar-is-a-projection.md) |
| 2026-09-26 | **The menu bar is a projection: section menus from the ribbon, the rest from a menu-bar placement** (§7's `Placement`, §10.3's title bar). v5-14 draws a menu bar as the window's top row with the window controls at its end; §7 named menus among the projections and no placement could say *this is in File*. A section's menu is its ribbon section; `menu-bar` places the application menus' items; every ribbon command is reachable through the bar (set equality); an unavailable item is disabled, not hidden; the overlay moves to the menu bar's row. **Rejected:** Electron's application menu built from the registry; a menu file of ids; section menus from their own placements | §10.3's single-row title bar carrying the window controls; §7's placement union without `menu-bar` | [0107](DECISIONS/0107-the-menu-bar-is-a-projection.md) |
| 2026-09-26 | **A translucent surface is held to its floors over everything it can sit on** (§10.2's categories). v5 draws every panel translucent over a lit ground, and the check read an `rgba()` as opaque. Three categories without obligations — `ground`, `glow`, `tint` — and `@over` on a translucent surface; each pair is held against the worst colour its surface can present; the dialog-glass block becomes one `float @over any`. Recorded after its code commit in the same unpushed range. **Rejected:** reading rgba as opaque; the base ground only; a block per translucent surface | §10.2's check against a surface's single value | [0106](DECISIONS/0106-a-translucent-surface-is-held-over-everything-it-can-sit-on.md) |
| 2026-09-26 | **The section rail's order is the owner's v5 order** (§10.3's rail clause). The owner's v5 design lists the sections Home, Organize, Edit, Comment, Forms, Protect, Review, Tools on every screen that draws the rail and in its prototype's section table; the order was M3's and binding, so it changes here rather than in the code. `SECTION_IDS` is the one list the rail and ribbon iterate, the active-section setting takes its values from it, and a case pins the sequence. **Rejected:** keeping M3's order and drawing the design's elsewhere — two orders for one list | `BUILD-PROMPT.md` M3 (:1054-1055), *"Home, Comment, Edit, Organize, Forms, Review, Protect, Tools"* | [0105](DECISIONS/0105-the-section-rails-order-is-the-owners-v5-order.md) |
| 2026-09-25 | **Organize shows the pages as a grid, and page commands act on the pages selected there** (§10.3's canvas clause, §7's command context). The owner's v5-09 draws the Organize section's canvas as a grid of page cards with a selection, *"Drag to reorder · Ctrl+click to multi-select · Delete removes"*; §10.3 named one thing in the canvas and nothing gave a command more than one page. The canvas's view now follows the rail's active section, the grid is `Thumbnails` laid out across it (one reorder, one lazy draw), the selection is per document in its store and cleared when the version moves, and `targetPages(context)` is the one reading of which pages a page command means. **Rejected:** an organize dialog; the grid as a document panel; a grid toggle of its own beside the section; commands reading `page` beside a selection-aware set | §10.3's *"Canvas (the star, quiet chrome)"*, which named one view | [0104](DECISIONS/0104-organize-shows-the-pages-as-a-grid-and-page-commands-act-on-the-selection.md) |
| 2026-09-25 | **The bridge's `invoke` refuses a preload channel's id** (§5's preload-channel paragraph). ADR-0099 kept `document.openDropped` from the page because *"the page's client is typed over renderer channels only"*. That is a compile-time fact about page code; the bridge's `invoke` forwards any channel string at runtime, so page script could have called it with a path it spelt, which is the forgery the ADR exists to rule out. Found reading the ADR against the preload before building it; nothing was built on the gap. `invoke` now refuses every id in the contract's preload-channel list, and only the preload's own `openDropped` sends one. **Rejected:** checking the sender in `main`, which cannot tell the preload's `ipcRenderer` from the page's `invoke`, since both arrive as the same frame; a per-drop token, rejected in ADR-0099 for the same reason; a second, non-contract IPC name for the path, which is the same hole under a name nobody declared | §5's *"so page code cannot name it"*, added 2026-09-24 | [0099](DECISIONS/0099-a-dropped-file-is-opened-by-the-preload-and-its-path-never-reaches-the-page.md) (correction 2026-09-25) |
| 2026-09-24 | **A selection survives a command that keeps the walk, and the Properties tab edits it** (§6, §7's `Placement`). v5-02's Properties tab changes the selected mark as each control is used, with no *Apply*, and ADR-0041's rule — a selection is dropped when the version moves — would empty the tab on every change. The contract's `KEEPS_THE_ANNOTATION_WALK` names placing, restyling and retexting; **measured** on a page of four kinds, including a note whose rewrite adds a `/Popup` to `/Annots`, each leaves the walk exactly as it was, and removal and reply are the controls that change it. After one applies, the renderer re-reads the walk at the version it produced and selects the same indices, dropping the selection on any other version. `properties` is a placement drawn at the tab's foot, for *Reply* and *Delete*. Author, blend and the creation line are not built: the walk carries none of them. **Rejected:** dropping the selection; renderer arithmetic over the old items; a per-answer flag; keeping *Apply*; footer buttons named by id | §6's selection rule for commands that keep the walk; §7's placement union without `properties` | [ADR-0102](DECISIONS/0102-a-selection-survives-a-command-that-keeps-the-walk.md) |
| 2026-09-24 | **A ribbon placement may name a menu** (§7's `Placement`). v5-08 draws Forms › Data as *Export* and *Import* over six format commands, which `exportFormDataCommand` keeps as six on purpose — *"a dialog whose only control is a three-way choice spends a click on something the menu can say."* Placements in a group naming the same `menu` draw as one captioned button opening them; it is one primary unit to the fold and does not combine with `secondary`. **Rejected:** a format dialog; six primary buttons; one format as the primary; a menu declared by the surface | §7's ribbon placement with no menu | [ADR-0101](DECISIONS/0101-a-ribbon-placement-may-name-a-menu.md) |
| 2026-09-24 | **A ribbon placement may be secondary, and the rail has a foot** (§7's `Placement`, §10.3's rail clause). The owner's v5 design draws four Home groups and nineteen tools where the running ribbon places fourteen in *File* alone, and says the rest fold into each group's *More*; the width fold cannot say *less-used*. `prominence: 'secondary'` on a ribbon placement puts a tool in its group's *More* at every width, absent meaning primary, a group holding at least one primary. The design's Settings gear sits at the rail's foot, and `rail` joins the union as a projected surface. **Rejected:** a layout file of the design's buttons; removing what the design does not draw; an `order` threshold; prominence on the command; one section-wide *More*; Settings in the title bar | §7's `Placement` with seven surfaces and no prominence; §10.3's rail as the eight sections alone | [ADR-0098](DECISIONS/0098-a-ribbon-placement-may-be-secondary-and-the-rail-has-a-foot.md) |
| 2026-09-24 | **A dropped file is opened by the preload, and its path never reaches the page** (§5's bridge, §10.3's start-screen clause). A drop is a page event whose `File` has no path, and a contract channel taking a path is L2's violation. The bridge gains `openDropped(file)`; the preload resolves the path with `webUtils.getPathForFile` — invariant 1's third name — and asks main on `document.openDropped`, a preload channel the page's client cannot name; a `File` built in script resolves to no path, so the page cannot forge one. **Rejected:** handing the page the path; intercepting Chromium's navigation-on-drop; a drop token main cannot issue; exposing `getPathForFile` to the page | §10.3's *"Drag-drop a PDF anywhere to open"*, which had no mechanism | [ADR-0099](DECISIONS/0099-a-dropped-file-is-opened-by-the-preload-and-its-path-never-reaches-the-page.md) |
| 2026-09-24 | **A recent file shows where it is and a preview, both made in main; the wordmark is Marcellus** (§10.3's start-screen clause, §10.4's type clause). The design draws each recent file as a card with a picture of page 1, its name and *"Today · Documents › Leases"*. The location is a branded `DisplayLocation` main writes, at most two folders and never a drive or full path, which no channel accepts; the picture is kept by main from when the document was open, asked for by handle on `document.recentPreview`, deleted with its entry, and a Privacy setting, on by default. The wordmark is Marcellus (SIL OFL, bundled, licence in `NOTICE`), because it is artwork and not chrome. **Rejected:** a full path the start screen trims; rendering previews at launch; the Windows thumbnail cache; no preview; a runtime webfont | §10.3's recent files with no stated content; §10.4's *"No webfonts for UI chrome"* read as covering the wordmark | [ADR-0100](DECISIONS/0100-a-recent-file-shows-where-it-is-and-a-preview-both-from-main.md) |
| 2026-09-24 | **A translated block keeps the page's layout** (§3's in-place editing row). The first page translated end to end was correct and unusable: a title wrapped at its own old width, a grown heading overprinted the paragraph below, and the paragraph broke raggedly line by line. So a one-line block wraps at its column — the larger of its own edge and the page width less its left margin — which the in-place editor gains too; `editTextBlock`'s blocks carry `fit`, and `shrink` scales a translated block uniformly by the largest factor whose layout ends above its original bottom, found by bisection on trial pages closed without generating (5 of 5 discard, measured), never below 0.6; and a block's soft-wrapped lines — where the next line's first word would not have fitted — are joined before translation. **Rejected:** moving later blocks down; a fixed shrink step; one factor for the whole page; a percentage-of-width soft-wrap test | ADR-0096 Decision 5's wrap edge for a one-line block, and its *grows downward* for every edit | [0097](DECISIONS/0097-a-page-is-translated-as-one-block-edit-and-a-font-that-cannot-carry-it-falls-back.md) |
| 2026-09-24 | **A page is translated as one block edit, and a font that cannot carry the words falls back to a standard one** (§3's in-place editing row, §3.2's grouping rule). The owner ordered *Translate document text* built once the provider registry and in-place editing had landed. Measured over the corpus: a run's own font carries an accented Western string for 132 of 457 runs, so ADR-0096's refusal would leave most of a translated page untouched; a twin in the nearest standard font — never embedded, since every reader supplies the fourteen — carries it for 308 of 325 of the rest (positive control 316, `中` 0). So a write the run's font cannot carry becomes a standard-font twin, refused only when the twin cannot carry it either; `editTextBlock` carries a page's blocks, so a translated page is one command, one checkpoint and one undo; and the grouping gains exactly one more consumer — a translation written back into the blocks it was read from. `main` reads the page and asks the provider through `streamChat`; the renderer dispatches the write. Languages are those WinAnsi can write. **Rejected:** refusing and reporting untranslated blocks; embedding a system font; a second command writing text blocks; one command per block; the renderer sending the text; MuPDF's units, which cannot be written back | ADR-0096 Decision 2's one consumer, Decision 5's *one command per block* and its whole-edit refusal | [0097](DECISIONS/0097-a-page-is-translated-as-one-block-edit-and-a-font-that-cannot-carry-it-falls-back.md) |
| 2026-09-23 | **Text is edited in place on the page, in blocks that reflow** (§3's in-place editing row, §3.2's grouping rule). The owner rejected Edit text's line-picking dialog — *"what if the page is full of text"* — and supplied a recording of the standard: every block outlined in place, a caret on click, the paragraph reflowing as it is typed into, a click away committing. Three clauses stopped it and each was written for the dialog: ADR-0049 licensed the grouping only while it reached *a dialog a person answers*; its extent could not leave the kernel; and nothing could write a line the page did not have. **The rule keeps its shape and changes its consumer** — the in-place editor, where the grouping is drawn around the words it would replace and nothing is written until a person types. Blocks join lines by gaps compared against the line's own height, a relation like ADR-0049's overlap. `editTextBlock` is one terminal command per block: it diffs each line by `lineEdit`'s rule (moved to `@monstera/shared`), wraps a line wider than the block into new objects in the line's last run's font — measured by laying out the object that will be written, 355 of 457 against summed glyph widths' 176 — moves later lines down, reads every write back from the live text page and refuses before generation when a font cannot carry what was typed (426 of 457 round-trip; the control 0 of 642). **Rejected:** keeping the dialog beside it; a dialog per block; summing glyph widths; letting the renderer lay out; an invertible prior that would restore half an edit; blanking deleted lines; a spacing constant | ADR-0049 Decision 3's consumer and its *"the extent does not leave"*; `replaceTextObject` as the only in-place write | [0096](DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md) |
| 2026-09-23 | **The title bar projects the application's own commands** (§7's `Placement`, §10.3's title-bar clause). The owner's design (2026-09-22) puts **Donate** and **Rate Us** in the row between the document tabs and the command search, and each is an ordinary command opening a dialog; §7 had five surfaces and none of them was that row, so the only way to draw them was a hand-written list inside `TitleBar.tsx` — the second wiring place §7 forbids and `check:secondwiring` scans that directory for. `title-bar` joins the union carrying `emphasis: 'primary' \| 'normal'` and an `order`. **The `emphasis` is on the placement and not on the command**: the design gives Donate the filled accent and Rate Us the outline, and a surface reading a command's id to decide that is the same layout table one field narrower — the argument the 2026-09-08 row makes for a ribbon group being a `MessageKey`. **The tabs, the search and the switcher stay the bar's own controls**, ADR-0067's rule taken rather than restated: each holds a value and a command's `run` takes none. §10.3 is amended in the same commit, because a surface added to §7 while §10.3 still described a three-part bar is the law contradicting itself in the shape audit item 7 exists to catch. **Rejected:** writing the two buttons in by hand (cheapest, and most harmless-looking at two commands); placing them on the ribbon, whose sections are about what you do to a document, where the two controls that are about the application would land beside About; reusing `start-screen`'s `slot`, which names a place on a screen not drawn while a document is open; `order: 1` meaning primary, a convention in a number no type states; and a variant on the command, which Highlight's three surfaces already contradict. | §7's `Placement`, five surfaces; and §10.3's title-bar clause, which named three things | [ADR-0095](DECISIONS/0095-the-title-bar-projects-the-applications-own-commands.md) |
| 2026-09-22 | **A dialog may report before it answers** (§7's dialog clause). The owner's Settings design applies every change at once — *"Changes save as you make them"* — and ADR-0038's one-`resolve` shape cannot express it: props carry no function, this renderer has no context, and a body that wrote settings itself would be a second writer. The body now also gets `update`, validated by the same result schema and not closing; `ask` takes where those go, and the command still writes. Rejects a callback in the props schema, the body writing through its own store, a context carrying the store, and keeping *Save* | `BUILD-PROMPT.md`:608-611's settings groups say what Settings holds, not how it applies | [0094](DECISIONS/0094-a-dialog-may-report-before-it-answers.md) |
| 2026-09-22 | **Chat history is off by default, encrypted in `main`, and keyed by the file** (§8). The owner's specification: saving is a setting, off by default, stored encrypted like keys, cleared from Settings › Privacy. The renderer holds no path and no cipher, so `main` owns a `chat-history.json` whose entries are `safeStorage` ciphertext keyed by a SHA-256 of the file's path; three channels by `DocId`; `main` checks the setting on every save. Rejects renderer storage, keying by `DocId`, the path in the clear, and one blob for all history | none in `BUILD-PROMPT.md`; the owner's AI design of 2026-09-15 (D11's assistant row) named no store, key or channel | [0093](DECISIONS/0093-chat-history-is-off-by-default-encrypted-in-main-and-keyed-by-the-file.md) |
| 2026-09-22 | **Office import is deferred: LibreOffice's single-instance pipe cannot exist inside the container** (§3's *Office document → PDF* row). The owner's decision. Contained, LibreOffice creates `\\.\pipe\OSL_PIPE_…` before converting; the create is refused with error 5 because an AppContainer may create pipes only under its own `LOCAL\` namespace, the name is fixed in LibreOffice's code, and its start-up loop then retries for ever. Nothing ships for it; the converter seam, `containedProgram`, provisioning and the research stay for a reopening. Rejects weaker containment for this converter (threat model §2) and a custom LibreOffice build (too costly now) | `BUILD-PROMPT.md`:494, D9's *Office import (LibreOffice)*, and LibreOffice among :399's native binaries | [0092](DECISIONS/0092-office-import-is-deferred-because-libreoffices-pipe-cannot-be-contained.md) |
| 2026-09-22 | **Cloud storage: a declared provider, a build-configured client, and a local working copy** (§8, network). Stage 9's cloud row, Microsoft and Google first, against the owner's registrations. A provider declares its sign-in, API and download hosts; client ids — and Google's Desktop secret, which Google declares non-confidential — are build configuration from the environment or a packaged `oauth-clients.json`, never in the repository; Microsoft's redirect string is `localhost` because Entra ignores the port only for that host, while the listener stays bound to `127.0.0.1`; tokens are secrets; a cloud file opens as a working copy and *Save back* uploads it, refusing when the file changed since it was opened. Rejects committed identifiers, a token-brokering back end, opening from memory, overwriting without a check, and a manifest-edited `127.0.0.1` registration | `BUILD-PROMPT.md`:365's *Cloud providers — id, auth, list, fetch*, which named no client, redirect or save route; ADR-0059 Decisions 1 and 2 for these two providers, corrected there | [0091](DECISIONS/0091-cloud-storage-a-declared-provider-a-build-configured-client-and-a-working-copy.md) |
| 2026-09-19 | **Optimize is MuPDF's own image rewriter, reached natively, in the compose host, as a copy** (§3's optimize row). The owner's route: `pdf_rewrite_images`, which the WASM build does not bind, through the shim and koffi from a contained host. The compose host, because it holds no document and a native fault there poisons nothing; a copy, because the open document's writer is a live WASM session and the sizes must be compared before anything is kept — a result that is not smaller is not written. Measured over the corpus through two new shim exports: −10.6%, −11.6% and −25.6% at three settings, page counts held, 4 of 4 tagged documents keeping their tree, with a control that must shrink and one that must be seen tagged. The first product consumer of `monstera_mupdf.dll`; the document pipeline's migration stays unbuilt. Rejects Ghostscript (drops the structure tree from 4 of 4 tagged documents), a rewriter of our own (B3a), rewriting the open document, the MuPDF host, and a fourth host | §3's *"loaded by nothing the product runs"*, for the shim, from the feature commit | [0087](DECISIONS/0087-optimize-is-mupdfs-native-image-rewriter-in-the-compose-host.md) |
| 2026-09-19 | **A scanned table is read by a service that answers tables, and Tesseract is not a table engine** (§3's *Finding a table* row). The owner's decision: Azure through its Layout model, which returns table structure itself, and Claude asked for the table as structured output. ADR-0073 measured why the recognising engines were open — a scanned table's rulings are pixels, so recognised words reach MuPDF's table read as an unruled table — and left two routes, a service that answers tables or a grid over word boxes, which ADR-0034 refuses. Tesseract answers words and lines, so it could only take the second and is dropped. Both services run in `main` through their existing client (key, polling, Azure's delete), are sent the whole pages the person chose after the export dialog says so, and report spans, which become the sheet's merges; neither reports a cell's fill, which stays a stated limit. Rejects Tesseract with a grid, Tesseract's words through MuPDF's table read (ADR-0073's reading 3), a drawn region per table, and fills read from the raster | `BUILD-PROMPT.md`:502's *force-OCR* table-detection engine, and [ADR-0073](DECISIONS/0073-a-table-is-the-engines-table-read-asked-as-its-own-table-writer-asks.md) Decision 5 | [0086](DECISIONS/0086-a-scanned-table-is-read-by-a-service-that-answers-tables.md) |
| 2026-09-18 | **Handwriting is read by a service, and the local TrOCR engine is removed** (§3's recognition row). The owner's decision of 2026-09-17: TrOCR's models are fine-tuned on the IAM Handwriting Database, whose terms are non-commercial research only, and the small model publishes no licence — a restriction on use that no notice or pinned digest meets. The engine, its model downloader and cache, the ONNX Runtime files and their notice entries, its proof, its settings and Excel's local-handwriting option go; five reading engines become four. Handwriting means Azure Document Intelligence or Claude, already declared network engines. Azure's analysis result is deleted after every read, where it had stayed on the service for 24 hours; Claude's handwriting model is chosen by measuring Sonnet 5 against Opus 5; the handwriting dialog says to add a key in Settings; and the application removes the model cache it created. Rejects keeping the engine behind a notice (the terms restrict use, not attribution), a personal-use switch (nothing can verify it), and retraining on licensed data | `BUILD-PROMPT.md`:475's *local handwriting OCR (TrOCR …)* and :806's TrOCR/onnxruntime stack; ADR-0052's local engine and its 2026-09-17 runtime correction | [0085](DECISIONS/0085-handwriting-is-read-by-a-service-and-the-local-engine-is-removed.md) |
| 2026-09-18 | **Every command declares how its effect reaches the screen, and one the view model cannot express makes the session's bytes main's image** (§2). Measured in a live run: a merge read back five pages from disk while the window showed three, and a delete left the deleted page drawn — the renderer at version 2 held the opened file's byte length exactly, because a MuPDF command lands in the session and replaces no image, and the view model carries rotations. ADR-0032's own trigger — the first command its model cannot express — had fired in Stage 2 unnoticed. Each declaration now names `'view-model'` (`rotatePages`), `'image'` or `'nothing-drawn'`; after `execute`, `undo` or `redo` of an `'image'` command the bus makes the session's bytes main's canonical image inside the lane. Undoing a terminal entry joins it, read from the code as the same defect. Rejects a page map in the view model (it cannot express a merged page, a crop or an annotation), an undeclared refresh after every command (it serialises for a rotate and leaves the choice to nobody), and inferring it from the writer. Cost not yet measured and named so | §2's *"A LIVE-SESSION mutation reaches the screen through the view model, not through the bytes"* | [0084](DECISIONS/0084-a-command-the-view-model-cannot-express-refreshes-the-image.md) |
| 2026-09-17 | **The right contextual panel holds tabs, and the assistant is one of them** (§10.3). The panel was one surface holding the style controls and the selection's properties; the owner's AI design (2026-09-15) puts the assistant in it **as a tab**, correcting D11's row, which said *dialog*. It takes the left panel's shape: named tabs, one open at a time, persisted per person, with the panel's own collapse unchanged. Rejects a dialog (asking about what you are reading should not mean leaving it), a tab in the left panel (whose tabs are the document's contents), a third panel, and the ribbon's Studio overlay (which exists in one layout mode) | Nothing withdrawn: §10.3's panel keeps what it holds, and gains a second tab beside it | [0083](DECISIONS/0083-the-contextual-panel-holds-tabs-and-the-assistant-is-one.md) |
| 2026-09-17 | **`main` may push to the renderer, on declared event channels with the same discipline** (§5). The contract was request-and-answer over one `invoke`, and Stage 9's assistant streams: the provider answers in pieces, keys never leave `main`, and §9.27's CSP gives the renderer no network to ask for itself. An event registry gives each event an id, a zod schema and a bound; the bridge gains `subscribe` and nothing else; an event is addressed to a subscription the renderer opened, and one it did not open is dropped; stopping goes through an `invoke`, so Stop reaches the provider rather than leaving the work running. Rejects polling an `invoke`, one event channel with a `kind` union, a `MessagePort` beside the bridge, letting the renderer call the provider, and delivering the answer only when complete | Nothing withdrawn: §5's four generated surfaces and its one-validated-boundary rule stand, and the second direction takes the same discipline | [0082](DECISIONS/0082-main-may-push-on-declared-event-channels.md) |
| 2026-09-17 | **Emailing a document is the Windows Share sheet, reached from `main` through WinRT** (§9.17). The owner chose the route (Q13, 2026-09-14); Electron's share menu is macOS-only, so the sheet is `DataTransferManager` through `IDataTransferManagerInterop`, whose activation is `combase.dll`'s, which §9.17's list excluded. Measured unpackaged, with no UI shown: `GetForWindow` on a window answers `S_OK` and on a null handle `0x80070578`; a koffi-built delegate registers; a package given a folder's items reads back one item by name, and one given none answers `0x8004006A`. `main` binds `combase.dll` on the first share. The sheet itself is an owner-present live run | nothing; `BUILD-PROMPT.md`:504 is met, not superseded | [0080](DECISIONS/0080-emailing-a-document-is-the-windows-share-sheet-from-main.md) |
| 2026-09-17 | **The handwriting engine's runtime ships; only its model weights download** (§3's OCR recognition row). The owner's decision. ADR-0052 kept ONNX Runtime on demand because the models' downloader exists anyway; what bundling buys is a feature whose code never arrives from a CDN at run time. Measured: an npm dependency is refused by the notice — `onnxruntime-web` 1.29.0, `onnxruntime-common` and `guid-typescript` ship no licence text — so the three runtime files are provisioned from the registry tarball, pinned by its integrity and by the SHA-256 each file already had, and ONNX Runtime's `LICENSE` and `ThirdPartyNotices.txt` at `v1.29.0` are committed and rendered; no component in them is GPL-2.0-only. `cdn.jsdelivr.net` leaves the download host list | `BUILD-PROMPT.md`:806, *"the TrOCR/onnxruntime stack … follows the same pinned-hash-on-demand pattern as its models — never bundled"*, for the runtime only; the models stay on demand | [0052](DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md), corrected 2026-09-17 |
| 2026-09-17 | **Barcodes are zxing-cpp's, read in the engine host and written for the place-image command** (§3). D10's *barcode generate & read* had no row, and MuPDF's barcode support is absent from the WASM build the kernel loads. The owner asked for one library by licence that reads and writes: `zxing-wasm` 3.1.4, whose four-package tree is MIT and audits clean, carrying zxing-cpp (Apache-2.0) and zint's library backend (BSD-3-Clause), whose texts the package omits and the notice will render. Measured: QR, Code 128 and Data Matrix round-trip through a MuPDF page raster; a blank page reads none. Reading is in the host, because the pixels are a document's; generation is in `main`, loaded on first use | nothing | [0076](DECISIONS/0076-barcodes-are-zxing-cpps-read-in-the-engine-host-written-for-the-place-image-command.md) |
| 2026-09-17 | **PDF/A-2b is Ghostscript's `pdfwrite`, contained, and what it removes is reported** (§3, §8). The row read *unexecuted*. Measured: conda-forge's Ghostscript 10.08.0 (five files; statically linked components licence-checked, none GPL-2.0-only) passes veraPDF 1.30.2's PDF/A-2b on a generated H6 fixture and on 11 of 11 corpus documents once the output intent is passed inline from its ROM's sRGB profile, and fails two rules without it. Its exit code is 0 under every compatibility policy on a document whose annotation it cannot carry, and policy 2 prints *aborting* while writing a passing file — so policy 1, and its *not permitted in PDF/A* lines are the report. §8's converter contract gains: diagnostics are read on success too. veraPDF and a Java runtime validate in development and never ship | nothing; `BUILD-PROMPT.md`:505 is met | [0075](DECISIONS/0075-pdfa-2b-is-ghostscripts-pdfwrite-and-what-it-removes-is-reported.md) |
| 2026-09-17 | **A print is MuPDF's raster sent through the system print dialog and GDI, from `main`** (§3, §9.17). D10's *print* named the raster and forbade the DOM, and said nothing of how a raster reaches a printer; every Windows route goes through `gdi32.dll` and `comdlg32.dll`, which §9.17's *"nothing else"* excluded. Measured: two MuPDF rasters drawn with `StretchDIBits` into a *Microsoft Print to PDF* device context printed as two pages, each within a mean 0.14 of 255 of the raster sent for it and 17.5 from the other's. `main` binds the two libraries on the first print, not at startup. The same clause was short by `userenv.dll`, which `main` has bound since 2026-08-23 | nothing; `BUILD-PROMPT.md`:504-505 is met, not superseded | [0074](DECISIONS/0074-printing-is-mupdfs-raster-through-the-system-print-dialog-and-gdi.md) |
| 2026-09-17 | **A table is MuPDF's table read, asked as MuPDF's own CSV writer asks** (§3, §3.2). D10's *Excel: table detection* had no row, and the one reading of `FZ_STEXT_TABLE_HUNT` (2026-09-10) said it made extraction worse. That reading asked `segment,table-hunt`; `output-csv.c` also sets `vectors` and `accurate-bboxes`, and `stext-table.c` proposes a table per raft of vectors, so without them a ruling line proposes nothing. Measured on MuPDF 1.28.0 and 1.28.1: the option alone gave every one of six generated grids two columns; the CSV writer's set gave all four ruled grids exactly and both unruled ones two columns, and on the corpus it reported none of the lists and prose the option alone read as tables. A third per-consumer read, `table`; the 2026-09-10 figures are corrected in place in §3.2 and in ADR-0013. The four recognising engines stay undecided: a scanned table's rulings are pixels | ADR-0034's *"the first feature whose subject is a table owes the reading"* (a trigger, now fired); no founding clause | [0073](DECISIONS/0073-a-table-is-the-engines-table-read-asked-as-its-own-table-writer-asks.md) |
| 2026-09-17 | **Office Open XML exports are written by this build over `fflate`, in the engine host** (§3). D10's Word, PowerPoint and Excel rows had no writer. The record's answer, `exceljs`, cannot be adopted beside the record's own notice rule: measured in scratch trees, `exceljs` reaches five packages shipping no licence text, `docx` two and `pptxgenjs` two plus two high-severity `image-size` advisories — all three through `jszip` to `isarray@1.0.0`. `fflate` is one package, MIT, with its text. The parts each export needs are written here, composed a page at a time and streamed, so `main` holds a page's text and never the document's (ADR-0035; the ADR's same-day correction moved this from the engine host to `main`), and proven by opening the output in Word, PowerPoint or Excel. Rejected: the three libraries; an exception to the notice rule; vendoring a licence text a package does not ship; LibreOffice's PDF import; waiting for the owner | `BUILD-PROMPT.md`:67, *"Use exceljs"* — the *"never xlsx"* half stands | [0072](DECISIONS/0072-office-open-xml-exports-are-written-by-this-build-over-fflate.md) |
| 2026-09-16 | **Layout-preserving text is Poppler's `pdftotext`, run as a contained separate process** (§3). The *Text extraction* row's layout half read *NO WRITER, and choosing one is the owner's*; the owner chose Poppler through the external-converter seam. `pdftotext -layout` 26.09.0 runs under the contained launcher's `converter` kind, granted only the input and output directories — measured there with an ungranted-stage control and an outside-the-pair control. The build is conda-forge's, pinned per package; the twenty-two files it loads are licence-checked and none is GPL-2.0-only, FreeType being taken under the FTL where the package index's field read `GPL-2.0-only`. Rejected: a grid over MuPDF's lines amending ADR-0034; plain text only; linking Poppler into a host; the `poppler-windows` zip, which ships an unpinned environment and no licence texts | `BUILD-PROMPT.md` D10's "layout-preserving when Poppler available", already withdrawn as a conditional by ADR-0013 | [0071](DECISIONS/0071-layout-preserving-text-is-popplers-pdftotext-in-a-contained-process.md) |
| 2026-09-16 | **A page image is encoded as WebP by libwebp's WASM, in the engine host** (§3). D10's *Pages → PNG / JPEG / WebP* had a writer for two formats: MuPDF 1.28.0's pixmap and Electron's `nativeImage` encode no WebP. The owner chose `@jsquash/webp` on 2026-09-16. It encodes the pixmap MuPDF's export rasteriser already draws, inside the host beside it, with the package's own `.wasm` bytes handed to its `init` because the default loader fetches by URL and fails under Node. Rejected: promoting `sharp` (a second image stack, and a development dependency the owner kept out of production); encoding in `main` (the page's buffer across the pipe for nothing); a WebP writer of our own (a second opinion about libwebp's format); dropping WebP from the row | `BUILD-PROMPT.md`:500 names *Pages → PNG/JPEG/WebP* and no encoder | [0070](DECISIONS/0070-a-page-image-is-encoded-as-webp-by-libwebps-wasm-in-the-engine-host.md) |
| 2026-09-16 | **A writer's `apply` takes one named request, and every field is required** (§3.2). `CommandExecution<W>.apply` — ADR-0023 Decision 10's seam, the one member every command crosses to reach a session — carried four positional parameters with `source` and `reads` optional, because the interface is generic over the kinds routed to a writer rather than over one kind. **A function that ignores trailing parameters is assignable to one that passes them**, so each of the six implementations and four forwarding sites on that member could drop either and compile, and each short one was indistinguishable from a correct writer whose table declares neither. One was a drop: `composition.ts`' live MuPDF writer forwarded `(session, command)` from `9c53f05` (2026-08-31, written before a command could name a second document) to `631ff46` (2026-09-16), so from `238cf2f` (2026-09-05) **every command copying from a second open document reached the engine host with `source === undefined`** — Merge PDFs, Insert from PDF, Replace page and Import page as OCG layer, four rows reading *done* that had never worked in the running application. Both halves of the wired-tools pair were green because **the delegate is between them and neither crosses it**; the live run found it. Decided: `ApplyRequest<W, K>` = `{session, command, source, reads}`, all four **required**, the last two typed `\| undefined` rather than declared optional — under `exactOptionalPropertyTypes` an omitted key does not compile (B5), a forwarding delegate has one thing to forward, and `localPdfiumExecution`'s `_source?: never` placeholder stops being needed. **Does not close a `session`/`source` swap**, which is the same type and is a wiring fact: `compositionHost.test.ts` asserts which handle reached the host, as `pageMerge.test.ts` does for the `sources` axis's own one-way binding. Rejected: fixing the four rows alone (Rule 0's half-fix); a lint rule about delegate arity (a second opinion about assignability, B3a); required positional parameters (two adjacent bare `undefined`s at eleven call sites, the transposition risk restored); per-kind derivation (the correlated-union limit every writer file already casts around); branding the positions (the brand would be applied at the call site that is wrong) | Nothing in the founding record names this member's parameter list. `commandRouting.ts`' own note that the optionality *"makes this a one-line change rather than four"* is superseded: that convenience is the defect's mechanism | [ADR-0069](DECISIONS/0069-a-writers-apply-takes-one-named-request.md) |
| 2026-09-14 | **A tagged document's structure is MuPDF's, read on its own request** (§3, §3.2). D8's *reading-order / tagged-PDF inspection* had no §3 row, and MuPDF's type surface declares no structure-tree API, so the open-looking route was a `/StructTreeRoot` walker of our own — a second opinion about the standard, in the shape ADR-0034 rejected. **Measured on MuPDF 1.28.0**: the engine's `structured` option returns the tag roles, nested, in structure-tree order, independent of stream and visual order; the product options alone give segmentation's `Div` blocks in stream order; the product options plus `structured` match `structured` alone on the fixture. On the owner's corpus 4 of 11 documents are tagged and on 5 of their 8 text pages the orders differ. Decided: `structured` is a per-consumer opt-in named in the substrate module and never shared; the read asks for the product set plus it, on `engine/page-text` through a closed request field, parsed by the one reader; no sibling channel, since the largest tagged page read is 0.397% of the bound. Rejected: our own walker; `structured` for every consumer; `structured` without the product options; a sibling channel; waiting for an engine API | Nothing: `BUILD-PROMPT.md`:491 names the feature and no mechanism | [ADR-0065](DECISIONS/0065-a-tagged-documents-structure-is-the-engines-read-on-its-own-request.md) |
| 2026-09-14 | **Text extraction's layout half has no writer, and choosing one is the owner's** (§3). The row named MuPDF for "plain and layout-preserving". ENGINE-SPIKE H7's layout part, executed today against `pdftotext -layout` (Xpdf 4.00) on generated fixtures with the generator's own truth, found MuPDF's lines right on every fixture and **no layout output**: `asText()` gives one line per text line under every option the engine names, and an unknown option throws, so the options reach it. A row grid over those lines is the clustering ADR-0034 keeps out of the kernel, and it failed a `/Rotate 90` page when laid out in display space. So the row now says plain is MuPDF's — streamed a page at a time under ADR-0035 — and the layout writer is undecided among a grid amending ADR-0034, Poppler or Xpdf through the external-converter seam, and plain only | `BUILD-PROMPT.md`:500's *"layout-preserving when Poppler available"*, already withdrawn as a conditional by ADR-0013; this row's own claim that MuPDF covers layout | [ADR-0013](DECISIONS/0013-pdfa-export-and-text-extraction-engines.md), corrected 2026-09-14 |
| 2026-09-14 | **A page imported as an optional-content layer is MuPDF's, in the writer that already owns `/OCProperties`** (§3). D9's *Import page as OCG layer* straddled two rows with different writers: *drawing onto pages* is `@cantoo/pdf-lib`'s, and `/OCProperties` is written by `layers.ts` alone, after MuPDF's own layer API was measured not to survive save. Built on the first row it would have given `/OCProperties` a second writer. Decided: one §3 row for the operation, to MuPDF. The source page's content becomes a Form XObject carrying `/OC`, with inheritables pushed down and one graft map, and the group joins `/OCGs` and `/D/Order`. **Measured before it was written**: MuPDF 1.28.0 lists the layer after save and reopen, and with `/D /OFF` renders byte-identically to the untouched page; PDF.js 6.2.108, the renderer, draws the source's content at its place when on and hides it when off. Rejected: pdf-lib; marked-content wrapping (`BDC … EMC`, which needs a `/Properties` resource and a content edit); `setLayerVisible`; flattening ([ADR-0064](DECISIONS/0064-a-page-imported-as-a-layer-is-mupdfs-because-the-layer-is.md)) |
| 2026-09-14 | **An Office file is converted by a pinned LibreOffice through an external-converter seam that shares the hosts' containment and none of their protocol** (§3, §8). D9's *Office import* had no matrix row, and the seam ADR-0013 said LibreOffice "already requires" existed in no law and no code. The contained factory launches one program with no arguments. Decided: a §3 row; a converter contract in §8 (provisioned executable, no shell, one granted input and output, isolated profile, no macros, job-object bounds); and the factory generalised rather than copied. **Provisioning verifies TDF's detached signature as well as the SHA-256**, in one `node:crypto` module, because `gpg` is ambient. **The MSI is fetched from four pinned mirrors**, because both TDF hosts answer it with a 302 to a mirror chosen by location, which no host lock can follow. Rejected: converting in `main`; a fourth engine host; the machine's installed LibreOffice; an online service; the digest alone; following TDF's redirect with the lock loosened. Unmeasured, and read by the provisioning commit before any feature: administrative unpack without elevation, headless conversion, `soffice.exe` inside an AppContainer, forcing macros off, and the unpacked size ([ADR-0063](DECISIONS/0063-an-office-file-is-converted-by-a-pinned-libreoffice-in-a-contained-process.md)) |
| 2026-09-14 | **A page index in a command payload names the version it was read at** (the command table's `targets` axis, first stated by the 2026-09-06 row). ADR-0062 Decision 5 refuses a reimport when the document moved since the page left, and did not say where; a comparison before dispatch is a race across the lane. `replacePage` gains `version`, `CommandTargets` gains `'page'`, and the bus's `#refuseIfStale` makes the refusal atomic, as it does for the nine kinds that name an annotation, a field or a text object. `replacePage` is renderable, so the payload change is an amendment. | ADR-0062 Decision 5's unstated comparison; `replacePage`'s `targets: 'none'` | [0062](DECISIONS/0062-a-page-edited-in-another-application-leaves-as-a-named-file-and-returns-by-the-one-open-route.md), correction 2026-09-14 |
| 2026-09-13 | **A page edited in another application leaves as a named file and returns by the one open route** (§8's external-applications bullet; threat model §1.11 and §2's row for `main`). D9's *Edit page in external app & reimport* needed four things nothing registered: a file another program can reach, the operating system's handler for it, noticing its save, and putting the page back — on a bridge of one `invoke` function with no push. Decided: extract to a file the person names; `openExternalEditor` launches only a `.pdf` this application just wrote; a directory watch filtered to the name, whose events only schedule a digest check after a quiet second (measured on Windows under both runtimes: every save pattern reaches the watcher, and every event arrives twice); `document.awaitExternalEdit`, a wait bounded at 30 s; and a reimport the person asks for, through the one open route as a visible tab and `replacePage`, refused if the document's version moved. | Nothing: the founding record's catalog line names the row and nothing more, and no sentence in this document said `main` hands the operating system nothing else. `entry.ts`' comment calling `openInBrowser` *the one route by which this application opens a URL outside itself* stays true — the new launcher opens a file, not a URL | [0062](DECISIONS/0062-a-page-edited-in-another-application-leaves-as-a-named-file-and-returns-by-the-one-open-route.md) |
| 2026-09-13 | **A URL a person chose is fetched through one guard that pins every resolution** (§8's network rule; threat model §1.10). D9's *Open from URL* is the first fetch of an address this application did not write, and the SSRF guard the law names had no module and no seam. `guardedFetch.ts` connects every hop through a `lookup` that checks every address the resolver answered and hands the socket exactly those, so the address connected to is the address checked; a literal host, which never reaches `lookup` (measured), is checked before the request. The blocklist is IANA's registries, read and dated in the ADR. The body streams into the save pipeline's temporary file rather than being held in `main`, so `atomicWrite`'s first stage takes a writer; a body without `%PDF-` in its first 1,024 bytes is refused before the rename. The system proxy is not used, stated. | Nothing in the founding record: Part C8's SSRF clause (`BUILD-PROMPT.md`:405) is built, not superseded. Within this document, §8's timestamp sentence *"No authority a person types exists until the SSRF guard above does"*, whose condition this makes true while the feature stays unbuilt; and `atomicWrite`'s byte-array temporary stage | [0061](DECISIONS/0061-a-url-a-person-chose-is-fetched-through-one-guard-that-pins-every-resolution.md) |
| 2026-09-13 | **A file picked for import is parsed and composed in a third contained host, which holds no document** (§3, content composition and the one host body; threat model §1.9 and §2). D9's Markdown → PDF met threat model §2's *document parsing of any kind* outside `main`, and the placement was measured before it was decided: `marked` 18.0.13 exhausted its heap on 2,000 levels of nested list and Node aborted, and `micromark` 4.0.2 ran past 90 s on two of eight inputs, while `markdown-it` 15.0.2 bounded all eight. The compose host is a third entry through the one body — its own container moniker, entry and containment verdict, built at the first import, and an ending that affects no open document. It owes `engine/probe-containment`, a granted area's `engine/open` and `engine/close`, and its own channels, and none of `apply`, `capture` or `invert`, which carry a writer's command union. What crosses is names and byte counts. ADR-0039's *a JavaScript throw is catchable* is recorded as not covering heap exhaustion, and the writers it placed in `main` are not moved. | `BUILD-PROMPT.md`:258's content-composition row, which named `pdf-lib` for new-document generation from Markdown, CSV and images and no process for reading the source | [0060](DECISIONS/0060-an-imported-source-is-parsed-in-a-contained-host-that-holds-no-document.md) |
| 2026-09-13 | **A sign-in is Authorization Code with PKCE as a public client, and its redirect returns on loopback for one request** (§9, security and network). D7's DocuSign row is the first OAuth sign-in and nothing in the law covered a browser's redirect reaching `main`; Stage 9's cloud providers take the same route, so it is decided once. The redirect is `http://127.0.0.1:{port}`, opened for one sign-in and closed when it arrives, loopback-bound by IP literal, one path and one `state` (RFC 8252 §7.3, §8.3); the sign-in runs in the person's own browser; tokens are secrets in `secretStore`; each provider's hosts are declared and the network rule is unchanged. A private-use scheme is rejected: a Store package needs a manifest declaration, and another app can register the same scheme. Two premises are unconfirmed and carry triggers in the ADR. | `BUILD-PROMPT.md` Part F's *DocuSign key/account/basePath* and D11's cloud-storage tokens, which named secrets and no sign-in route | [0059](DECISIONS/0059-a-sign-in-redirect-returns-on-loopback-for-one-request.md) |
| 2026-09-13 | **An RFC 3161 timestamp request may be plain HTTP, to a declared authority, and the token is verified before it is embedded** (§9's network rule; §3's digital signatures row). D7's TSA row found that the widely used authorities publish HTTP endpoints only and that no SSRF guard exists, so a timestamp server a person types is not buildable. The network rule gains **one** exception, for a timestamp request to a host in the contract's authority list: integrity comes from verifying the token — status, content type, imprint, nonce, signer, key usage, and the signing-certificate identifier RFC 3161 §2.2 requires (added by the ADR's same-day correction) — through `signedDataCheck.ts`, the one RFC 5652 verifier. The network reaches the kernel through a port the composition supplies, and a failed timestamp refuses the signing rather than signing without one. Sources read and dated in the ADR. | `BUILD-PROMPT.md`'s *Network: HTTPS only, host-locked per purpose* (line 405) and §9's restatement of it, for a timestamp request only; `BUILD-PROMPT.md` D7's TSA clause, which named no transport. Invariant 9 is not loosened: it governs pinned artefacts, and a reply that is new on every request cannot be one | [0058](DECISIONS/0058-a-timestamp-authority-is-verified-not-trusted-and-its-request-may-be-plain-http.md) |
| 2026-09-13 | **The network engines are one declared set, main holds one recogniser per engine, and a provider's key is the provider's** (§3's recognition row). D6 gained a second network engine after Stage 6 closed — Claude, beside Azure Document Intelligence — and *which engines run in main* was three literals: a composition branch, a request arm, and a pre-read **ternary that would have recognised any new engine as handwriting**. So `NETWORK_OCR_ENGINES` is declared once in the contract, main's recognisers sit in a record keyed by it, and each takes the host's raster and frame (ADR-0052 §7). Claude's raster is sized so the service never resizes it and its answer is re-validated in the kernel; every stop reason but `end_turn` is refused by name, because a refusal arrives as HTTP 200. **The Anthropic key is one secret, in an `ai` category, that Stage 9's provider registry takes** rather than a second recogniser key. Sources read and dated in the ADR. | ADR-0052 Decision 6's per-engine placement as call-site literals; `BUILD-PROMPT.md` E5's `AiProvider` key, which this places ahead of Stage 9 | [0057](DECISIONS/0057-a-network-recogniser-is-keyed-by-engine-and-a-providers-key-is-the-providers.md) |
| 2026-09-12 | **The Settings dialog derives a control from a setting's schema, an enumerated setting titles its members, and a secret is write-only** (§7's Settings row). §7 has said the registry derives *the entire Settings dialog* since Stage 0, and measured 2026-09-12 no dialog exists: nothing calls `inCategory`, `settings.loadSecrets` or `settings.saveSecret`, so a setting without its own command has no surface — the theme cannot be changed, the Azure endpoint and key cannot be entered, and D6 row 8's tool, whose visibility reads a key the renderer's store can never hold, cannot appear. Building it is registration except for one thing: an entry carries one title, and an enum's members are values rather than words (B9), so **an enumerated setting now carries a title per member**. The dialog derives one control per schema kind, excludes by name the kinds with no honest generic control, answers its command (ADR-0038), and a secret is **write-only** — `settings.loadSecrets` answers which ids are stored and never a value, which E5 requires and the channel did not do. | `BUILD-PROMPT.md` Part F's entry fields *(id, type, default, category, i18n key, `secret?`, migration)* | [0056](DECISIONS/0056-the-settings-dialog-derives-a-control-from-a-schema-and-a-secret-is-write-only.md) |
| 2026-09-12 | **Unlocking an encrypted document is an open, the password crosses into the host, and `needsPassword` is banned** (§3.2). `BUILD-PROMPT.md`:255 assigns encryption to MuPDF and says nothing about how a password reaches it, because nothing in any declaration says what the reaching costs. Measured 2026-09-12: `needsPassword()` is `pdf_needs_password`, which is `pdf_authenticate_password(doc, "")` — an authentication attempt, and a failed attempt re-derives and so **destroys** the file key a successful one left. One such call after a correct password takes a page from 24 structured-text blocks to zero and rasters it blank, the engine inflating streams nothing decrypted. Three consequences are law rather than practice. **Unlocking is an open**: one attempt per `openDocument`, the host holding no locked session between attempts, which makes *a session authenticated against and lost* unrepresentable on the wire rather than a state to be caught — the rejected shape is an `engine/authenticate` call on a held session, cheaper by one parse and reachable into exactly that state by any caller that sends two attempts. **The password crosses into the contained host**, because MuPDF is there by invariant 25 and `main` parses nothing; this grants the host no capability, since a host that opens an unlocked document already holds the plaintext and a host handed a password holds the same plaintext one call later — the containment is for the parse. **And it does not persist**: not in main, not on a record, not in a diagnostic, so invariant 22's `recycle` refuses on an unlocked document rather than rebuilding a session that cannot read it. The renderer learns `needs-password` and a minted pending-open token and nothing else, by invariant L2's own rule. | `BUILD-PROMPT.md`:255 (silent), `document.open` takes no parameters (§5) | [0055](DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md) |
| 2026-09-12 | **A recogniser runs where its INPUT can reach, and the third one's input is the network** (§3's recognition row). ADR-0052 Decision 2 put recognition inside the engine host and gave the reason twice — the input is a bitmap this build produced beside the rasteriser, and 1.7 MB of it would otherwise cross a pipe for ~20 KB of answer. That is true and it is about the two **local** engines. D6 row 8's Azure Document Intelligence is an HTTPS call, and **invariant 25 gives the host no network at all** — the same sentence that made TrOCR's download main's job — so it executes in `main`. **The placing rule is per engine and is the one already used for the download**: only the process with the network may do the thing that needs the network. What it gives up is exactly what Decision 2 protects, the raster crossing a boundary; that is unavoidable and cheap in those terms, since the bytes are leaving the machine regardless and a local pipe hop is nothing beside the upload. **No second rasteriser and no new channel**: `engine/snapshotRegion` already writes a region's PNG into the granted output directory (ADR-0044's shape, so a payload scaling with what the reader dragged never crosses), and it gains **the matrix mapping that PNG's own pixels back to PDF user space** — six numbers, bounded — so the page transform, the crop origin and the `/Rotate` stay in the one process holding them. A main-side reconstruction would be the second place that knows the frame, agreeing on unrotated pages and wrong on the rest, which is finding FFFFFF-1 in a third engine. Sending a rasterised **region** rather than the document also keeps the service's answer in `pixel` — Azure reports `inch` for a PDF — so this removes a unit conversion rather than adding a frame, and it sends what the reader asked about rather than their whole file. The endpoint is an ordinary setting and the key a **secret** one through `secretStore.ts`; `BUILD-PROMPT.md`:621's AI settings group is a Part F *category*, not a registry dependency, and Azure DI implements no part of `AiProvider`. **Rejected:** a network-capable engine host (invariant 25 by name, whose own argument is that a host reaching a socket can send a document through one); a third host with network and no document (answers the invariant literally, buys nothing — the thing needing containment is the parse, and there is none here — and costs a second containment story to keep true); sending the document rather than a raster (the service receives the whole file where one region was asked about, a privacy answer nobody chose, and a document-scaled payload on a channel); recognition in the renderer (invariant 2 gives it no bytes, and its raster is PDF.js's, which the 2026-09-10 §6.1 amendment makes a *view* concern). **Not claimed, and written into the row rather than here**: nothing has run against the live service, so every fixture asserts a reading of the documented schema and not the service's behaviour | §3's recognition row as amended 2026-09-11, whose *"both execute in the host"* named two engines and read as a rule about the concern | [ADR-0052](DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md), addition of 2026-09-12 |
| 2026-09-11 | **The download rule is law, with two derived forms and one proof between them** (invariant 9). D6 row 7 fetches a model in the shipped application at a user's request, and its FEATURES body recorded the blocker as a choice between moving `scripts/lib/fetchVerified.mjs` into a package, shipping `scripts/` with the app, or keeping two implementations. **All three share a false premise** — that provisioning and the application must reach one module — which §1.1 refutes in its own words: `scripts/` is *"the code that runs before dependencies exist"*, and an on-demand download runs long after every build. Measured on the ordering rather than argued from the principle: `ci.yml` provisions Electron at a step **before** *Typecheck and build*, and the Guards job runs no `npm ci` at all, so a bootstrap module importing `dist` would import something that does not exist yet on one job and can never exist on the other. So the question is not which module both use but **what the rule is and where it is written**, which is invariant 27's discipline exactly — *copy only where the reader cannot reach the source, and a copy that exists must be proven equal*. The invariant now carries **four** guarantees rather than one, and the widening is on two axes: it read *"downloaded **executables** are hash-verified before any parser touches them"*, where the subject is every fetched artefact and the digest is the **last** of four checks. `packages/kernel/src/verifiedDownload.ts` is the application's form, placed by asking **both** of §1's axes and recording that they agree — its subject is the OCR runtime's cache, and by [ADR-0024](DECISIONS/0024-execution-mode-is-a-placement-axis.md) it executes in `main`, where `apps/desktop/` would be *permitted* rather than required, and it needs no Electron API. Equality is **behavioural and never textual**: two implementations in two languages agree as text only by accident, and a comparison that moves both sides together is indistinguishable from absence. Every refusal case is built from an input the **absent** guard would let through — right digest, under the ceiling, a fetch that would have succeeded — and where an end state is ambiguous the case asserts the **decision**: the scheme refusal asserts the injected fetch was never called, the digest case that it was called exactly once. **Rejected:** moving the rule into a package (it inverts §1.1 — the bootstrap layer importing what it bootstraps); shipping `scripts/` (it ships the hooks, the provisioners and the launcher, and invariant 26 keeps the launcher there *because* the directory sits outside both enforcers); generating one form from the other at build time (a build step cannot run before the build, and a generated file a reader cannot tell from an authored one); comparing the two as text; and one implementation with the second trusted, which is what a reader assumes whenever two files state one rule. **Not claimed:** the forms are not identical — retry policy, backoff, quarantine naming and error text are each form's own, so a difference outside the four is one nothing reports; and Part C8's SSRF guard for **user-supplied** URLs is still unwritten, both forms taking a compile-time host list where host-locking *is* the guard | Invariant 9's single clause, which named executables and the digest alone; and `BUILD-PROMPT.md`:937, which states it in the same words | [ADR-0053](DECISIONS/0053-the-download-rule-is-law-and-two-layers-enforce-it.md) |
| 2026-09-11 | **A second recogniser arrives on demand, reads a region, and never ships in the installer** (§3's recognition row). D6 row 7's TrOCR is a second answer to *a raster becomes characters and their boxes*, which is B3 unless the choice lives in one place: `OcrRequest` names the engine, both implementations answer a `RecognisedPage`, and nothing downstream chooses. **Measured before designing, and two answers are not the row's own wording.** The founding record's *"200+ MB runtime"* is `onnxruntime-node` and the figure is exact — **220,344,078 bytes** — while the WASM runtime a run needs is **13,961,845**, 6.3% of it; *never bundled* survives that anyway, because the models are **63,242,844 bytes** at the smallest and the downloader, the pinned digests, the cache and the clear-caches control have to exist whatever the runtime does. Bundling would remove no mechanism, only pre-pay a download for readers who never use the feature — which is the opposite of the two constraints that dissolved this month under the same check, and is why the check is worth running rather than its outcome worth expecting. **The pipeline runs without `@huggingface/transformers`**, whose tree pins that 220 MB native package, a **dev prerelease** of `onnxruntime-web` and `sharp`: measured by writing it, the glue is a resize-and-normalise, a greedy argmax loop and an **id→piece table**, because decoding a `Unigram`/`Metaspace` tokenizer needs no merge rules and no encoder side. The spike's first detokeniser assumed byte-level BPE, found nothing, and printed an **empty string** — the reassuring answer, on the one feature whose product answer is *this page has no text*. **The scope is a REGION and never a page**, and that is the measurement forcing a design rather than a limitation being accepted: TrOCR reads one text line, at **2,899 ms** of encoder warm and 569 MB resident, against **3.8–4.4 s for a whole page** through Tesseract — so a *recognise this page* control would work and take minutes, which is the wired-tools rule's own territory. Row 6's region gesture is already *read this part of the page*, so the handwriting engine is an option on that path and page and document scope stay Tesseract's. **Main downloads and the host reads**: invariant 25 gives the host no network, so main resolves a `userData` cache, fetches what is missing against a pinned SHA-256 and grants the directory — `tessdata`'s pattern, generalised — and `BUILD-PROMPT.md`:627's clear-caches control lands with the row rather than after it. **Not claimed:** the merged decoder's KV cache and `numThreads > 1` are unmeasured headroom, the latter failing in Node because the threaded build fetches its worker through a URL the file scheme does not satisfy; and **handwriting accuracy is unmeasured**, the spike having read printed text, because a labelled sample is not something this repository has and the corpus's content may not be quoted | §3's recognition row, which named one engine for the concern; and `BUILD-PROMPT.md`:806's figure for the runtime, corrected while its conclusion stands | [ADR-0052](DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md) |
| 2026-09-11 | **A pre-read may be parameterised by the command that needs it, and a stored-effect replay re-applies the pre-read it stored** (§8's seam, §4's log entry) — two amendments for one command, both found by writing its caller. D6 row 3 writes a page's recognised text into that page: §3's content-composition row puts the write on `@cantoo/pdf-lib`, whose byte-image `apply` is `(image, command)` and holds **no engine session**, while the read runs **inside the engine host** beside the rasteriser that feeds it — 1.7 MB of bitmap against ~20 KB of answer, and ADR-0014's constraint 1 keeping the model and the datadir ours. That is the row below's own shape, *an apply may also need a value read through another engine*, and its axis cannot express this instance. **Wall 1: a pre-read takes no argument.** `PreReadAccess` was `{ outline: () => Promise<…> }`, which is the whole shape an outline needs, because an outline is a property of the **document**; a recognition is a property of a **page** and there was nowhere to say which — and `Apply` hard-coded `R extends 'outline'` beside it, so a second member would have been resolved and then dropped on the way to the apply. `PreRead`'s members now carry a **`needs` type beside their value type**, and `PreRead`, `CommandReads` and `PreReadAccess` are all **derived from that one declaration**, so the halves cannot drift and a member cannot be added without saying both what it answers and what it must be told. **Each member keeps its own signature** — `access.ocr()` and `access.outline(page)` are both compile errors — where an optional argument on every member, the cheap widening, makes both legal and leaves the rule in a comment (QQQ-3). The **declaration** carries the one expression that turns a command into the needs, `reads` and `read` being one arm of a union so neither can be written without the other and a `reads: 'none'` command cannot carry a resolver; the bus still indexes nothing and reads nothing. **That is the first function in `commandDeclarations.ts`**, taken deliberately rather than slipped in: ADR-0026's property is that nothing can value-import an engine through that file, the expression imports nothing and copies two fields, and it is the only spelling in which the command's kind and the pre-read's needs are correlated **by the checker** instead of by a cast or a runtime refusal. **Wall 2: `redo`'s compile-time trigger fired, and it is the first trigger in this repository to fire as designed** rather than to be found stale. §3a names the case in its own words — *"OCR output moves with the engine version"* — and §4 reserves checkpoints for *"redaction, flatten, encryption and OCR"*, so `ocrPage` declares `reproducible: false, replay: 'stored-effect'`, which is precisely what `const replay: 'reapply-intent' = spec.replay` was placed in 2026-09-04 to catch. A **terminal log entry now carries the pre-read value the apply was handed** and redo re-applies that one: re-running recognition costs **3.8–4.4 s per page** again and, after a model or engine upgrade between the undo and the redo, produces a document **different from the one that was undone** — the silent divergence §3a exists ahead of any command to prevent. Required and nullable rather than optional, which is `CommandLog.trimTo`'s own rule (*"an obligation that arrives as an absent value is one a caller forgets to check"*), and not document-scaled: a page's recognition is bounded by `engine/ocr-page`'s 2,048 lines of 4,096 characters, beside a checkpoint that is a whole document image and already governs retention. **Rejected:** the recognised text in the command payload — L11 by inspection and ADR-0035 by measurement, extracted text at **3.59×** a document's bytes and never resident in main; one access member taking the whole command union and narrowing by kind, which puts a refusal in main for a state the declaration table makes unreachable; building the access object per command, which `documentCommands.ts` already does and which would make every *other* command supply an `ocr` member with no page to give it — a branch on kind in the composition root, the second routing place §6's mapped types exist to prevent; a second accessor object beside `PreReadAccess`, refused by `CommandInputs`' own argument about a fifth positional parameter; routing the command to MuPDF so the read and the write share a session, which is the row below's *"classifying by convenience, which is how a matrix stops being evidence"*; declaring OCR reproducible so the existing replay path serves it, which contradicts §3a's own example and fails invisibly; storing the resulting bytes as the effect, a second whole document image per entry and a second write path into the document; and a third log-entry kind, where `retainedBytes` and `trimTo` both classify on `kind === 'terminal'` and a third state they do not know about is DDD-1's asymmetry exactly. **`outline` is unmoved and that is the evidence**: it is the existing implementer, it is the member that takes no argument, and its cases are what say the seam was generalised rather than widened | §8's `Apply`, whose `reads` branch named one member of an axis it is parameterised over; `PreReadAccess`' zero-argument members; and §4's two-shape log entry, whose terminal shape carried no room for what an apply was handed | [ADR-0051](DECISIONS/0051-a-pre-read-may-be-parameterised-and-a-stored-effect-replays-it.md) |
| 2026-09-10 | **The OCR binding is Tesseract's core, driven directly** (§3). The row above names `tesseract.js`, which `BUILD-PROMPT.md`:473 names and this build cannot ship: its production tree reaches `tr46@0.0.3`, a package that ships **no licence file of any kind** while declaring MIT, and `scripts/release/generateNotice.mjs` refuses to render a NOTICE that drops it. **That refusal is not waivable by an ADR** — its own wording is imperative, an exception to it would be an override standing in for missing coverage, and the substance is worse than the check, because a package whose terms do not travel is the actual AGPL failure (`BUILD-PROMPT.md`:813) and the generator is only what noticed. **The whole chain is otherwise AGPL-compatible**; this is a missing-text failure and not a compatibility one, which is worth stating because *a licence problem* reads as the harder kind. `tesseract.js-core@7.0.0` is the package the WASM is actually in, declares **no dependencies at all**, ships an `Apache-2.0` LICENSE, and is the exact version `tesseract.js@7.0.0` itself depends on. Measured before it was chosen (`scripts/research/ocrCore.mjs`, same document, same page, same rasteriser, same dpi): **2,016 non-whitespace characters, 41 lines, 402 words every one of them boxed, mean confidence 94** — identical to the wrapper's reading — in 3.8–4.4 s against 4.8–5.2 s, instantiating in 51–83 ms against 579–1041 ms. The character count needed **resolving** rather than accepting: `GetUTF8Text().length` is 2,435 here, and printing both spellings showed the earlier figure was the non-whitespace one. What the wrapper sells is worker orchestration, and this build does not want it — recognition runs inside a contained host process, which is the isolation invariant 25 already provides — plus a model CDN ADR-0014 constraint 1 rules against, image loading for inputs that are already a PNG in the same process, and a result walker `api.GetJSONText()` makes unnecessary. The remaining sequence is about sixty lines. **Rejected: shipping it with an ADR exception** (above); **widening the generator's family rule** (it covers a per-platform binary variant whose terms are published once by its family, on three assertions — `tr46` is a standalone package, so the rule refuses it correctly, and it has already been widened once for `koffi`); **patching the dependency out** by `overrides` or a fork (a maintained divergence, for a CDN this build never calls); **a different binding entirely** (open, and `BUILD-PROMPT.md`:67's `xlsx`→`exceljs` rule is the record's own precedent for replacing a named library that fails the policy — not needed, because the core is the same Tesseract at the version the named binding pins). | `BUILD-PROMPT.md`:473's `tesseract.js`, under :67's adoption policy and :821-822's *both halves are law* | [ADR-0050](DECISIONS/0050-the-ocr-binding-is-tesseracts-core-driven-directly.md) |
| 2026-09-10 | **OCR recognition is its own concern and `tesseract.js` writes it, inside the engine host** (§3). The matrix carried the OCR text **layer** — the embedding — and nothing for turning a raster into characters, so D6's six recognition rows had no writer of record to register into and would each have picked one at a call site. Written before them rather than under them. **The measurement that decides it**: [ADR-0014](DECISIONS/0014-ocr-stays-inside-the-engine.md) keeps Tesseract and Leptonica inside MuPDF *"reached only through MuPDF's own OCR API"*, and its second ground is that *"the integration it needs is exactly the one already present"* — which is true of `monstera_mupdf.dll` and **false of the engine the application loads**. `scripts/research/ocrSurface.mjs` reads the artefact the kernel's own bare `mupdf` import resolves to and finds `tesseract`, `leptonica` and `ocr_` at **0, 0, 0** in the binary and **0** across its whole JavaScript surface, against **2, 4, 9** in the shim, each with a per-artefact positive control — and the first run of that instrument **failed its own control**, having looked for the JavaScript wrapper's class names inside a WASM binary, which is what an anchor is for. The MuPDF route is therefore not *available today*; it is available after the native reach decided on 2026-09-08 is built, which is 117 API members and would queue the whole stage behind an adapter migration. `.ocr` is closed either way by invariant 23. **Rejected: recognition in `main`** (a WASM engine in the process ADR-0026's barrel discipline and `proof:kernelload` exist to keep clear of engines); **recognition in the renderer, beside spell check** (its raster is PDF.js's or PDFium's, both *view* concerns by the 2026-09-10 §6.1 amendment, and making a display raster the input would make PDF.js a source of truth); **a second rasteriser inside a recognition worker** (B3a, against the *Print & export rasterisation* row); **waiting for the MuPDF route** (it re-orders Stage 6 behind an unbuilt migration for an integration this build cannot reach). | `BUILD-PROMPT.md`:473 names `tesseract.js` and :806 excludes it from the download-on-demand class; [ADR-0014](DECISIONS/0014-ocr-stays-inside-the-engine.md)'s second ground, whose premise is corrected there | [ADR-0014](DECISIONS/0014-ocr-stays-inside-the-engine.md) (dated correction, 2026-09-10) |
| 2026-09-10 | **PDFium's rasteriser is a second opinion about how a page looks, not a better one** (§6.1). The clause called it *"an optional higher-fidelity rasteriser behind a setting"* and the HD render row is that setting, so the phrase was the row's whole justification. **Two measurements refuse it.** `pdfiumRender.mjs` (2026-09-08) established that the only reference-free metric — each engine against its own supersampled render — ranks **hinting** rather than accuracy: an engine that deliberately fattens stems at low resolution is scale-inconsistent on purpose, scores badly, and looks better on a screen. So *which is better* has no answer a script can give, and none is available from anywhere else here. `pdfiumAgainstPdfjs.mjs` (2026-09-10) then measured the pair the setting is about — PDF.js as the product drives it, against PDFium at the same device size, **pixel for pixel** through a canvas readback extended to carry pixels rather than counts: **mean 0.645 levels over the canvas, 12.716 over inked pixels, 1.84% of pixels differing, worst 255**, with PDFium laying 99,561 inked pixels against PDF.js's 97,670. **They differ materially, and difference is not quality.** What changes is the feature's PURPOSE, which is why this is an amendment and not a rewording: the setting exists so a reader whose document one rasteriser draws badly can try the other. Shipping it as *higher fidelity* would have been a claim no measurement supports — the display-only defect with a settings entry on it, which is the objection `pdfiumRender.mjs` was written to test. **No ADR: this narrows a clause to what was measured rather than deciding between alternatives, and the measurements are the record.** The row's citation is corrected with it — the sentence is §6.1's, not §3's. | §6.1's *"optional higher-fidelity rasteriser behind a setting"* | — |
| 2026-09-09 | **A grouping of our own is permitted where no engine answers, and only where a person confirms it** (§3, §3.2). ADR-0034 settled the reading side by owning the engine's OPTIONS and implementing no clustering, and left one test for anything that came after — *does it read a coordinate to decide grouping* — with three routes for an engine that cannot answer. The editing engine cannot: **measured 2026-09-09** (`scripts/research/pdfiumLines.mjs`, PDFium 155.0.8044.0), `FPDFText_CountRects` answers **4 rects for four runs** whether the two sharing a baseline sit 170pt or 3pt apart, so its rects are per-RUN and there is no line answer to configure. Route 1 has nothing behind it, so this takes route 2 — a recorded engine gap, with the command that established it. **What PDFium does answer is the mapping**: `FPDFText_GetTextObject` resolved 40 of 45 characters to their page objects, the other five being its own *generated* spaces which `FPDFText_IsGenerated` flags — so a range of text becomes editable objects inside one engine's frame, and the cross-engine join stays refused on `proof:lineagreement`'s **52.9%** verbatim line agreement. **The editor therefore owns a grouping, by vertical OVERLAP** — a relation, not a threshold, so Part E2's *"constants change only with a corpus score"* has nothing here to govern. Exact equality was rejected on the same run: two runs on one baseline came back with tops 237.9 and 238.0. **What keeps it outside ADR-0034's ban is where its output goes, not what it reads**: an extraction path's grouping becomes text somebody takes as the document's content and a wrong answer is silent; this one reaches a dialog and nothing else, so a wrong answer is on screen with the words it will replace. The rule stays checkable — *does this grouping's output reach any consumer other than a dialog a person answers?* | Nothing withdrawn. ADR-0034's decision for the reading substrate stands entirely; this takes the route that ADR reserved and names the gap it required to be recorded | [ADR-0049](DECISIONS/0049-the-editor-groups-its-own-engines-runs-and-a-person-confirms-the-grouping.md) |
| 2026-09-09 | **A byte-image host's `engine/open` registers an AREA and parses nothing, and the wire differences belong to the writer SHAPE** (§3). Found by writing main's side of the call, hours after the decision it withdraws. **Two independent reasons.** A per-document open mints a per-document id and main has nowhere to keep one: `CommandBus` hands a byte-image writer the document's **bytes**, which carry no identity, and `SessionsByWriter`'s `pdfium` slot is typed the same way — ADR-0039 spent a decision removing identity from there, and putting it back is a worse trade than the one Decision 3 was making. And the benefit claimed was that main's `open-failed` handling would otherwise be *correct for one host and dead code for the other*; main's handling **poisons the document** (ADR-0023 Decision 9a), which is right for the engine the document is read through and wrong for one only needed to edit — so identical protocols would have made the existing handling wrong for the second host. **What replaces it:** the area's lifetime is the HOST's, a transfer buffer with a fresh file name minted per call, and a document this engine cannot read fails the call that needed it, at the moment the engine is wanted. Decision 2 is untouched and is why the channel still exists — the place is named once and no later message can move it. **And the general form:** the two hosts differ as `byte-image` and `live-session`, not as PDFium and MuPDF, so `coreEngineChannels` takes an engine's command schemas and one **wire shape** constant per `writerShapes` entry | ADR-0048 Decision 3, withdrawn in full. Decisions 1 and 2 stand, as does the six-channel split of the same day | [ADR-0048](DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md) |
| 2026-09-09 | **`engine/serialise` is the live-session shape's channel, and a second engine owes its own AppContainer profile** (§3). Both found by writing the PDFium host against the amendment below, the same day. **A byte-image host's session has no current bytes**, so *write the session's current bytes into the output directory* has nothing behind it — and a host declaring it would answer by copying its input to its output, which is that amendment's own *process answering questions with nothing behind it* wearing a working channel's shape. `engine/apply` is what replaces it: a byte-image apply writes its result into the granted directory and answers a **count**, which is `engine/serialise`'s own result schema, and `CommandExecution<W>` had declared the asymmetry all along — `apply` returns a `ByteImage` for a byte-image writer and nothing for a live-session one. **The general rule: a channel is engine-agnostic when its ANSWER means the same thing, not when every engine can be asked it.** This also settles what ADR-0047 deferred to the first PDFium command — the input and output **names** ride on `apply`, `capture` and `invert` for a byte-image engine only, through the schema set an engine hands `coreEngineChannels`, so a live-session client cannot name an output file and a byte-image one cannot omit one; the cost is two whole-image writes and one read per command, which is *whether capture and apply share one open* arriving as bytes rather than as a parse and is **still open**. **And the second host owes its own container profile**: `hostSessionDirectoryDacl` grants the AppContainer's SID, which comes from a shared moniker, so two hosts from one profile read and write each other's areas and *a breach of one engine would hold the other's documents* would be true of two processes as of one — the separation is in the principal, not the process count | The seven-channel split of 2026-09-09 becomes six plus one live-session channel. Nothing else in that amendment moves: the twelve reads, the granted area and the parse-once open all stand | [ADR-0048](DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md) |
| 2026-09-09 | **A host's reader set is its own engine's, and what a host holds between commands is a granted AREA** (§3). The 2026-09-08 amendment required *one host body, parameterised by engine* and left two things unstated that a second host cannot be built without. **The nineteen channels split seven engine-agnostic — `probe-containment`, `open`, `serialise`, `close`, `apply`, `capture`, `invert` — and twelve MuPDF document-model reads, and a second engine owes NONE of the twelve.** They are MuPDF's model answered by MuPDF's host; a second host declaring them and stubbing them would be a process answering questions with nothing behind it, and implementing them would be a second reading of a model this package already has one reader for (B3a). `EngineChannelsFor<W>` is where it is said, so main's PDFium client cannot express `engine/annotations` — B5 over a runtime refusal, and the runtime still terminates on an undeclared channel because a compile-time property says nothing about what arrives on a socket. **The table entry generalises to a granted area** — the pair main already names `SessionArea` — with a document session as the live-session engine's addition. `HostSession` holds its directories against the id deliberately: *a `serialise` that carried a directory would be a channel through which a confused main could redirect the document's bytes on every save*, so a byte-image host taking directories per call would give up a containment property as a side effect of ADR-0047's decision about where a parse lives. **And a byte-image host's `engine/open` parses once and discards it**, so `open-failed` means the same thing from both hosts at the same point in the same protocol; what that parse costs on a large document through PDFium is **not measured and not claimed**. **Amendment only: nothing is built on it.** **Not decided:** how input bytes reach a byte-image host, whether capture and apply share one open, HD render's reader session, and the containment branch — ADR-0023 Decision 16 is decided and unmeasured, and gates the branch rather than the body, since no editing command reaches the install root | Nothing withdrawn. §3's 2026-09-08 amendment stands unaltered; what is added is the two questions it left open, both of which the first PDFium command would otherwise have answered under a feature | [ADR-0048](DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md) |
| 2026-09-09 | **An in-place text edit is a byte-image command, and it generates content once** (§2, §8). `writerShapes` declared `pdfium: 'live-session'` from Stage 0 with nothing behind it, and building the second host on that would have answered **by accident** a B4 `savePipeline.ts` carries in writing — *two live-session writers each return the whole document from `serialise`, and nothing in the law says which bytes win* — which [ADR-0039](DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md) Decision 2a names as firing on *"PDFium in Stage 5"*. **The shape argument needs no timing**: the renderer reads main's canonical image through `PDFDataRangeTransport` and the view model carries `{version, pageCount, rotations}`, so a live-session edit would be correct, undoable, savable and **invisible** — ADR-0039 Decision 3's defect arriving in a second engine. Making it visible means the bytes become main's image, which is the round trip a byte-image command already performs; so the live session buys nothing the renderer can use and costs the rule, a session table inside a contained host, and a second live entry in `SessionsByWriter`. **The second decision is measured** (`proof:editcost`, seven controls, ordinal assertions only): `FPDFText_SetText` is 0.007–0.029 ms and flat, while `FPDFPage_GenerateContent` after a set runs 0.17 → 29.18 ms and tracks the **document's content** rather than the edited page — 500 pages of one line costs 12.54 ms against 500 × 40 at 29.18, and 50 × 400 costs 23.93 with a tenth of the pages. Forty replacements on one page: **199.6 ms per-call against 14.6 ms once, 13.7×**, one generate flat in k and the k=1 case demanding the two strategies AGREE as its control. So generation belongs to the command — [ADR-0045](DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md)'s shape one operation along — and `replaceTextObject`'s set-and-generate was correct for exactly one replacement — the adapter is `replaceTextObjects` since 2026-09-09, taking a list and generating once, so the expensive spelling no longer exists to be reached for. **The PDFium mechanism behind the scaling is not established and is not guessed at.** **Not decided:** how the input bytes reach the host (`ByteImageAccess.current` answers a `ByteImage` in main, the 2.00× [ADR-0030](DECISIONS/0030-a-remote-writer-does-not-open-from-an-image.md) exists because of; the candidate is `adopt`'s `SnapshotWrite`), whether capture and apply share one open, and the host's generalisation. A **reader's** session is explicitly outside the rule, so HD render is not blocked by it. **Amendment only: nothing is built on it.** Also corrected here: §2's *"`hostBody` is generic over the writer of record"* is a specification, not a description — `hostBody.ts` takes `CommandExecution<'mupdf'>` — and the tense is fixed rather than the requirement | §2's byte-image paragraph, which named only `@cantoo/pdf-lib`'s shape; and `engineSeam.ts`'s `writerShapes` entry for PDFium | [ADR-0047](DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md) |
| 2026-09-09 | **Invariant 25's containment is correct and cannot start on a Store install, and that half had never been written down** (invariant 25). ADR-0023 §5's premise P1 — *MSIX-installed files inherit read+execute for `ALL APPLICATION PACKAGES`, and every AppContainer is a member of it* — was carried unmeasured with three expiry conditions. The second fired: the owner's elevated read on 2026-09-09 returned three packages, `ALL APPLICATION PACKAGES` in none of them and `ALL RESTRICTED APPLICATION PACKAGES` in none either, with a per-package `S-1-15-3-…:(OI)(CI)(RX)` written instead — identical across two packages of one application and **not inherited**. An AppContainer's access check grants on the token's own package SID, that principal, or a capability the token holds; the host's SID is derived from a moniker `engineHostPlatform.ts` mints and `win32HostSurface.ts` encodes `CapabilityCount: 0`, so all three routes are closed under the install root, which is where the runtime, koffi and the shim live. **The failure lands earlier than the diagnostic designed for it**: `probeContainment` runs *inside* the host, so §5's P1 verdict cannot fire — the host dies before its first line, measured twice already (ADR-0025's re-extracted Electron, and `containerGrants.mjs`'s header). **And this machine is blind by construction**: the development grant names `ALL APPLICATION PACKAGES` *because* production was believed to, so the two configurations now differ in the principal, which is the one axis the choice existed to hold constant. Nothing about (c) and (d) is withdrawn and neither is ADR-0022; what is added is that a correct, unreachable mechanism is not a shipped one. Which of three routes restores the reach — a capability in the token, an app-writable copy, or retaking ADR-0022 — is Decision 16's, and it is undecided **and unmeasured** rather than chosen. | Nothing in the founding record; invariant 25's own silence about whether its mechanism can start where it ships, and ADR-0023 §5's premise P1 | [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md), corrected 2026-09-09 and Decision 16 |
| 2026-09-08 | **The asset axis is `'none' \| 'bytes'`, and the widening is a MISLABEL corrected rather than news** (§5). [ADR-0044](DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md) added the axis with the member spelt `'image'`, and its own header states the question as *"does this command carry BYTES that cannot travel on the wire the writer is reached over"* — a transport question, beside a content label. **The label was narrower than the concept from the day it was written**, and this amendment says so rather than presenting the widening as something learned since. The trigger is form-data import: an FDF is PDF syntax, so decoding it needs MuPDF, invariant 20 keeps MuPDF out of `main`, and the picked file's bytes must therefore reach the engine host by the one route bytes have. Declaring `'image'` for an FDF would have **worked** — the transport branches on `asset === 'none'` and reads no further — which is the argument for renaming rather than reusing: a label nothing reads is a label that stays wrong, and the next reader of the declaration table would have been told this command carries a picture. **`CommandAsset<K>`'s conditional is unchanged**: a kind whose payload has no `bytes` field still cannot declare the member, so the illegal state stays unrepresentable. **Nothing else moves** — the same granted `snapshotDirectory`, the same two transport modules, the same untouched `apply` signature, the same bytes in the log. **Rejected:** leaving the name and importing FDFs as `'image'` (a lie no mechanism can catch, since nothing compares the label to the payload); a second member per content type (`'image' \| 'form-data'`, which puts a content taxonomy on a transport axis and grows with every row); and inferring the axis from a payload carrying a `Uint8Array`, which ADR-0044 rejected on its own terms and which `insertImagePage` — bytes, `asset: 'none'` — is the standing counterexample to. | §5's *"A command declares `asset: 'none' \| 'image'`"*, and [ADR-0044](DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)'s member name | [ADR-0044](DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md), corrected 2026-09-08 |
| 2026-09-07 | **A removal's garbage collection belongs to the command that removes, not to the save pipeline** (§4, §8). §4 has required a removal-purpose command to classify itself since 2026-08-16, and flatten is the first one — with nowhere to put the classification: `commandDeclarations.ts` has nine axes and none is purpose, and `serialise(session)` takes no mode. Measured: `bake(false, true)` unlinks nine widgets and `saveToBuffer('')` writes all nine out again, the object count **growing** 49 to 55, so every flattened field's value stays readable to anything walking the xref rather than the catalog. A command declares `purpose: 'ordinary' \| 'removal'` and the adapter that owns its session records the removal and collects from then on — `serialise` takes no mode, because a live-session command produces no bytes of its own and a parameter would be one rule five callers apply. The second half is the amendment §4 did not already contain: `saveDocument` takes a `flush` and cannot collect bytes handed to it already serialised, and deferring to the disk save leaves the canonical image, the checkpoint, `readRange` and every copy/extract/export path re-deriving the rule. Collecting every save rejected on ADR-0008's *never a default* and on `foreignAnnotations.test.ts` pinning a divergence set measured for the plain path only | Nothing in the founding record — Part C4 states one pipeline and is silent on where a mode is applied | [ADR-0045](DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md) |
| 2026-09-07 | **Form fields: delete is its own concern, and MuPDF writes it** (§3). **THIS AMENDMENT ARRIVED AFTER THE FEATURE, WHICH IS THE PROCESS FAILURE B4 EXISTS TO PREVENT.** `deleteFormFields` landed in `6ec345d` writing a document property §3's matrix does not name — the matrix carried *fill*, *flatten* and *create* and no delete — and it was found by the stage audit rather than before the commit. Recorded here rather than quietly filled in, because §3.1 says every row was executed before the kernel was built on it and this one was not; the evidence exists (`scripts/research/formFieldDelete.mjs`) and its ORDER does not. **The substance:** MuPDF's `deleteAnnotation` removes a widget from `/Annots` and from wherever the field tree references it — a split field's `/Kids` 1 → 0, a group's 2 → 1 — and leaves a field with an empty `/Kids` that `@cantoo/pdf-lib` still lists by name, so the prune is owed and there is no field-level API to do it with. **The alternative that has to be argued rather than assumed** is that create and delete are one concern — the `/AcroForm` tree — and must therefore share a writer, which would put delete on pdf-lib beside create and make it cost the 225–320s this range measured for every byte-image row. This matrix already splits form fields by OPERATION rather than by structure (*fill* is MuPDF, *create* is pdf-lib, and both write field dictionaries), so a per-operation row is the table's own granularity rather than a new principle. **That reading is the reviewing seat's to overturn**, and it is stated here rather than settled silently. | §3's matrix, which named three form-field concerns and not this one, and §3.1's *"every row above was executed … before the kernel was built on it"* | — (the measurement is `scripts/research/formFieldDelete.mjs`; an ADR is owed only if the two-writers reading is taken) |
| 2026-09-07 | **A command may carry an ASSET, and it reaches the engine the way the document does** (§5, §8). Place image and stamps are one object — a `/Stamp` whose appearance draws an image XObject — so move, resize and delete already exist, and the image had no way to reach the writer at all. **The recorded block was the wrong wall.** `docs/FEATURES.md` row 128 said *"what blocks it is a number"*, 256 KiB against 64 MiB; measured 2026-09-07 the host's wire is **JSON**, so a `Uint8Array` arrives as an object of numeric keys, `MAX_IMAGE_BYTES`' own `instanceof` refines it away, and the encoding costs **8.4×** — no MuPDF-routed command has ever carried bytes, and raising the frame maximum would not help, since at 8.4× a 30 KiB image already spends 252 KiB of 256 and still arrives as the wrong type. **§3's matrix is NOT amended**: `:384` assigns *"Annotations (all types), appearance streams"* to MuPDF whole, and a writer of record chosen by pipe width is Rule 0's widen-the-type reflex one layer up. A third axis, **`asset: 'none' \| 'image'`**, joins `sources` and `reads` for their reason — a requirement of the apply, declared rather than inferred from a payload that happens to carry bytes — and the asset travels `snapshotDirectory`, which `engine/open` already grants the host READ on and which the document itself arrives through. Three properties fell out rather than being designed: the direction is the one the host may only read, so it grants the contained side nothing; the apply signature and every kernel caller are unmoved, the transformation staying in the two transport modules; and the log still holds the bytes, so undo, redo and `reproducible` are unaffected. **The strongest alternative was executed, not argued** — pdf-lib writes the `/Stamp`, MuPDF's widget-filtering walk sees it, `setRect` moves it **without regenerating the appearance**, delete removes it, and the `/Monstera_Authored` mark survives, five for five. It loses on a cost keyed on the wrong variable: one pdf-lib load and save is **197.3s and 224.8s, two runs, at 127,082 objects** against **0.57s and 0.64s at 122 objects and 199 MB**, and every byte-image row shipped so far is a document-level operation invoked once where a stamp is a repeated gesture. **That reading stands against the shipped byte-image rows and is deliberately not acted on here.** **Rejected:** chunking (refused by the frame constant's own header, at a boundary invariant 25 calls hostile); raising the maximum (a non-solution, and it spends *"a frame this size cannot be a document by accident"*); re-encoding the payload, which the constant's header demands be tried first and which an image has no reading for; resampling to the placed rectangle (degrades data the user supplied, and makes one field's bound a function of another's value); a content-stream image (renders identically, unselectable, unmovable, undeletable — which is the row); and a generic spill by size, which is the generous maximum that constant warns about, with a file behind it. **Built-in stamp artwork keeps its own block**, which this does not touch. | §5's account of the host pipe, which describes framing and validation and does not say what a payload the wire cannot express does; and §8's seam, whose axes were `sources` and `reads` | [ADR-0044](DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md) |
| 2026-09-06 | **An annotation this build wrote carries a private mark, and its absence is what foreign means** (§4). L5 named a `srcRef` marking scheme and never defined one, so *annotations it did not author* has never been a computable set — the clause was a description of an intention, and `pageAnnotations.ts`' header says so, refusing to invent a scheme inside the first drawing tool because the tempting fields already mean something else. [ADR-0041](DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md) closed the neighbouring question and said explicitly that it was not closing this one: *a handle says which one; the scheme says may I rewrite it*. **The mark is a private key on the annotation's own dictionary**, `/Monstera_Authored`, value boolean `true`, written at the single creation site and read at the single walk — the two functions that already mint and resolve the handle, for B3a's reason. **Measured before designing** (MuPDF 1.28.0, 2026-09-06): the key is accepted as a boolean, a name or a string; it survives a save, a reopen and a second save; and a key never written reads as `null` rather than throwing. **One-sided by construction, and that follows from the invariant rather than shortening it** — we may not write onto an annotation we did not author, so nothing can ever be marked *foreign*, and absence is what foreign means. **Provenance, not permission**: erasing or moving an annotation another application wrote is what the tools are for, and what L5 forbids is this build rewriting an object the person did not aim at. `ListedAnnotation` reports `authored`, which is what makes the set computable at the surface as well as in the kernel. Rejected: **`/NM`**, a per-page name **producers write**, so reading it as provenance misclassifies every foreign annotation whose producer set one — and it is one of the two entries MuPDF was measured re-encoding, so provenance would ride on a value known to change; **`/T`**, which means the author a person will eventually type and is the sidecar hack §3 bans; **a table in main**, which does not survive the save and reopen this invariant is about, and whose keys are handles meaningful against one version only; **inferring from `/AP`**, right about this project's fixtures and wrong about real documents, since most foreign annotations carry one; and **no mark at all**, which makes L5 vacuous rather than strict. **Stated limits**: a hostile document can write the key and claim to be ours, bounded by what the measurement found; annotations this build wrote before this commit read as foreign, and there is no repair that is not a rewrite on a guess. **The clause's own evidence is corrected here too** — *byte-identity is currently assumed, not measured* was executed on 2026-09-06 and is **false**: two entries of ten re-encode on a plain save, spelling rather than meaning, and text-identity is what holds. **Amendment only: nothing is built on it in this commit.** | §4's first save invariant, *"A save never rewrites annotations it did not author. `srcRef` marking; foreign subtypes and form Widgets pass through byte-identical. Byte-identity is currently assumed, not measured."* — of which the scheme was undefined and the byte-identity claim has since been measured false | [ADR-0043](DECISIONS/0043-an-annotation-this-build-wrote-carries-a-private-mark.md) |
| 2026-09-06 | **A gesture may span several presses, and the tool says when it is complete** (§6). The lifecycle modelled one press, some movement and a release — right for eight tools and unable to express three rows: polygon, polyline and cloud. All three failures are in the overlay rather than in any tool: `down` calls `begin` whenever a pointer goes down, so a second vertex discarded the first; `up` clears the gesture and commits, so a three-vertex shape committed after one; and nothing carried a finish signal, because for a drag the release is the finish. **The cheap widening was checked for first and found unnecessary one commit earlier** — the click gesture cost the platform nothing, since a click tool reads `startOf` and discards the rest — which is why this is an amendment rather than a fourth reflex to widen the seam. **`Gesture` records `presses` beside `points`**, its second widening and the same move as the first: the platform records what happened and each tool reads what it needs, where the alternatives were a parameter, a union or a second registry. Rejected: a `press` controller member, taking the lifecycle to five and making eight tools declare that a subsequent press means nothing to them; and deriving vertices from `points`, which decimates by distance and so cannot tell a click from a slow drag through the same pixel — the information is gone before a tool could read it. **`ToolController` gains `complete(gesture)`**, asked at pointer-up, and **no existing tool implements it**: `pointerPath`, which all eight already spread, answers `true`. That is what separates it from the `cancel` member the registry rejected — `cancel` would have been an empty body in twenty tools, this is one default a tool overrides when it means something else. Rejected: an optional member, where the overlay branches on presence and a misspelling silently gets the default; and a third `commit` return, which would put the lifecycle decision inside the function that builds payloads and widen seven signatures for a state they cannot produce. **The finish signal is a double press**, recorded by the platform and interpreted by the tool; Enter and a toolbar button are both real and neither is first, since one needs the overlay's focus behaviour settled and the other is a second control for a gesture already in flight. **Measured before designing**, because a gesture model is worth nothing if the writer cannot store the result: `Polygon.setVertices` stores `/Vertices` and computes `/Rect` with `/RD [2 2 2 2]`; `Polygon.setRect` is **refused**; `Polygon.setBorderEffect('Cloudy')` stores `/BE << /S /C /I 2 >>`, grows `/RD` to `[11 11 11 11]` and pushes `/Rect` past the page edge; and `PolyLine.setBorderEffect` is **refused** — *"PolyLine annotations have no BE property"*. So a cloud is a polygon with a border effect, not a third geometry, and the format refuses the polyline reading outright: three rows, two subtypes, one gesture. It also dissolves the **callout** question — one drag can define a box or a pointer and not both, and multi-press removes the premise. **Cancelling is still the absence of a member**: a half-drawn polygon makes abandoning matter more, and it would have been easy to read that as the trigger the original argument named — it is not, since the trigger was a tool holding a resource and a polygon holds only points. **The honest limit: `complete` is asked only at pointer-up.** A tool finishing on a move, a timer or a keystroke needs the overlay to ask there too, and that is the trigger rather than a call site added ahead of need. **Amendment only: nothing is built on it in this commit.** | §6's tool-lifecycle clause, which names `begin`, `update`, `commit → Command` and `cancel` and models a gesture as one press-to-release. It does not forbid a longer gesture; it cannot express one | [ADR-0042](DECISIONS/0042-a-gesture-may-span-several-presses-and-the-tool-says-when-it-is-complete.md) |
| 2026-09-06 | **An existing annotation is named by its place in the engine's walk, plus the version of that walk** (§6). `document.annotations` answers with page, kind and contents and **no identity**, so the eraser, select, `addAnnotation`'s inverse and a jump to the annotation cannot say *that one* — four D3 rows behind one missing concept. That is a B4 and `addAnnotation` was not: every command in the table is self-contained, carrying the whole of its intent, and applying one twice gives the same result or a second annotation but never the *wrong* one. Naming existing state is only meaningful against a particular version, and `grep -n docVersionSchema packages/contract/src/commands.ts` returned **nothing** — no command payload has ever carried one, so the concept does not exist to be configured. **The index is a position in MuPDF's `getAnnotations()`, not in `/Annots`**, and the difference is not theoretical: measured 2026-09-06 on one page carrying a text field and three squares, the walk answers **3** and `/Annots` holds **4**, because widgets are filtered out — so the two indices differ by the field count above them on exactly the documents Stage 4 exists for. One function mints and resolves (§3a: *which objects here are annotations* is the engine's rule). **The version travels in the payload and the kernel refuses a stale one**, which is `:305`'s rule on a different noun; the renderer already refuses to render a stale list, and a guard in the caller is a convention rather than a mechanism. **Rejected:** `/NM`, the format's own per-page annotation name — unwritable on a foreign annotation under `srcRef`, and *`/NM` where it exists, position where it does not* is two identity schemes for one question; **content addressing** by rect and kind, which is closer than it looks since staleness yields *no match* rather than a wrong one, rejected because two stacked identical marks become **unerasable** and refusing is not a state a person can act on, and because it makes the rect the identity that select exists to move; **a handle table in main**, which is this decision plus bookkeeping that can leak; **sending the index unchecked**, whose failure is a well-formed document with the wrong mark gone. **BUILT.** The mint landed in `5a5c87b`; `removeAnnotation`, the `targets` axis and the bus refusal followed, with the annotations panel's per-row control as the first caller. **The axis binds nothing at the type level and the ADR predicted it would**: `sources` binds one-way because it changes what an apply is handed, and this one changes what the bus decides *before* any apply runs, so a spec that names existing state is the same object as one that does not. An axis that changes a signature can be satisfied by ignoring it; an axis that changes a decision cannot be held by a type at all. What holds it is three bus cases plus a cast-only registration-defect case, and a mutual-assignability tie to the contract's list written in the same commit rather than a range later. | Nothing. §6 declared the geometry adapters and the tool controllers and never said how an existing annotation is named, because until `document.annotations` shipped nothing could read one | [ADR-0041](DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md) |
| 2026-09-05 | **An apply may also need a value READ through another engine, and the bus resolves that too** (§8) — an extension of the row below rather than a new decision, because it names a second instance of a shape that row already established. *Generate TOC from bookmarks* asked for it: §3's matrix at `:381` puts *"new document generation (markdown/CSV/**TOC**/image-to-PDF)"* on `@cantoo/pdf-lib` and the row above puts *"outline/bookmarks"* on MuPDF, while a byte-image `Apply` is `(image, command)` and holds **no session** — so a pdf-lib TOC would walk `/Outlines` itself, a second opinion about a question `destinations.ts`' `readDestinations` owns (B3a) that agrees for every ordinary outline and differs on a cycle, a name-tree destination, or an entry with no reachable page. **A `reads: 'none' \| 'outline'` axis sits BESIDE `sources`**, not folded into it: they answer *which documents* and *what pre-read data*, combine independently (a merge that regenerates a TOC is both), and one axis would make `sources: 'outline'` read as a document called outline. **`readDestinations` stays the one reader** — `documentCommands.ts` resolves the entries as it resolves sessions and the bus stays a router. **Resolved at APPLY time, inside the lane entry that writes**, because a TOC is almost entirely page numbers and an outline read when the dialog opened predates whatever the user did next. **Rejected:** the entries in the command payload — ADR-0038's established shape, and the renderer already holds them from `document.destinations`, so not even a second opinion; rejected on **staleness**, since a snapshot taken at an earlier `DocVersion` states page numbers for a document that may have lost pages, silently and looking correct, and refusing on a stale version makes *open the panel, delete a page, generate* a refusal the user must understand. **Rejected:** routing the TOC to MuPDF so read and write share a session — classifying by convenience, which is how a matrix stops being evidence; `setPageTransition` stayed on MuPDF because `/Trans` is a page attribute, not because it was easier. **Checked rather than assumed** when this was written: `grep -rn "sources:" --include=*.ts packages/` returned nothing. **The `sources` axis has since been built, the same day** — `CommandSources`, `Apply<W, K, S>`, `SourceRouting` on all fourteen declarations, and a cross-product `WriterBinding`; no command declares `'one'` yet, and Decision 3's bus parameter and this row's `reads` axis remain unbuilt. Building it corrected the row below twice: `Apply` needed a **third type parameter** rather than a lookup, because `commandDeclarations.ts` imports the seam and the seam cannot import it back; and the axis **binds in one direction only** — a `'none'` spec cannot supply a three-parameter apply, while a `'one'` spec can supply a two-parameter one, since a function that ignores arguments is assignable to a signature that passes them. That limit is carried as an `allow` case rather than worked around. | Nothing — it widens the row below before that row is built, rather than superseding a founding clause | [ADR-0040](DECISIONS/0040-a-command-names-a-second-document-by-docid.md) |
| 2026-09-04 | **A command may name a SECOND document, by `DocId`, and that document is open** (§2, §8). §3's matrix at `:372` assigns *"Page tree ops: delete/insert/extract/**merge**/split/crop/resize"* to MuPDF, so merge, insert-from-PDF and replace-page are specified work — and `Apply<W, K>` takes exactly one session, so a second document could not be expressed by any choice of arguments. That is what makes this a B4 where the two amendments before it were not: they registered into seams that already described them, and this one has no seam to register into. **Named by id**, because `WriterSession` is already a per-document map, `EngineSessionSource.sessions` already resolves one, and a `DocId` is the vocabulary the renderer already holds. **The source must be OPEN**, with a visible cost taken deliberately: *Insert from PDF* becomes pick, open, insert, where other applications hide the intermediate document. It buys one document-opening path — `DocumentService.open` is where identity is read, the merge-only dedup rule runs, the `FileHandle` is minted, the canonical image meets its ceiling and the engine session is granted its contained directory, and a second opener re-answers all five. **The sessions reach the bus as a resolved map**, not a lookup: the bus has never been able to find a document, and a lookup callback would be that index arriving by another name. **A `sources: 'none' \| 'one'` axis** sits beside the writer and §3a's two, so `Apply` is conditional on it as it already is on the writer's shape and every one-document command's signature is unmoved; declared rather than inferred from a payload that happens to carry a `DocId`, because the payload is the contract's and the session requirement is the seam's. **Rejected:** the source's bytes in the command (L11 by inspection, and a 200 MB IPC message); a path (L2, and a second opener); a transient `SourceHandle` (the tempting one — it removes the extra tab and re-answers identity, dedup, the ceiling and the directory, and leaks a lock on a user's file with nothing on screen to explain it); a pair session (bending the seam in place, changing every command's signature for what three need); assembling it in the renderer (every byte crosses twice, and PDF.js becomes a source of truth against §3.2). **Amendment only: nothing is built on it**, and ADR-0026's lesson is that a declaration shipped ahead of its implementation says so. | §8's `Apply<W, K>`, whose session parameter is singular, and §2's per-document framing — neither of which forbids a second document, and neither of which could express one | [ADR-0040](DECISIONS/0040-a-command-names-a-second-document-by-docid.md) |
| 2026-09-04 | **A byte-image writer's session is minted per command from the live session, and its result replaces both the session and main's canonical image** (§2, §8). Seven `docs/FEATURES.md` rows route to `@cantoo/pdf-lib`, which §3's matrix names at `:381` and the seam declares as `readonly 'pdf-lib': ByteImage`, and none could be built: nothing said where a byte-image `apply`'s input comes from or what becomes of the MuPDF session afterwards. **Two blocks recorded against it dissolve on a read** and are written down because the same misreadings are available to the next author — invariant 20 bans *native* engine code in main and pdf-lib is pure JavaScript with no binding, and the placement was already made by §3's matrix, so no host and no `hostBody.ts` generalisation is in question. **Input:** the live writer's `serialise`, never main's image, which finding OOOOO-1 measured as stale for the whole life of an open document — watermarking it would silently discard every command since open and produce a well-formed document built out of two states. **Result:** it replaces the live session through `DocumentRestore`, the mechanism [ADR-0037](DECISIONS/0037-checkpoint-restore-and-the-replay-that-is-not-needed.md) already built and `composition.ts` already composes, whose entire parameterisation is *which bytes*. **A pdf-lib session is minted for one call and never stored**, which makes `documentCommands.ts`'s open B4 — *"two live-session writers each return the WHOLE document from `serialise` and nothing in the law says which bytes win"* — unaskable rather than answered, and leaves it live for PDFium in Stage 5. **The refresh ADR-0032 rejected is taken, on the trigger ADR-0032 itself wrote**, and the arithmetic is what changed rather than the judgement: its 2.00× was a serialise on every command where none was performed, and this is none per command on a path that already performs one — a byte-image `apply` returns its image, and the input serialise is the checkpoint `execute` already takes for every `terminal` entry, which every non-invertible content command is. The peak is bounded by a shape that already exists and ADR-0021 already prices. **Not measured and named so:** the wall-clock of that serialise on a large document. **Rejected:** running pdf-lib in the engine host (containment exists for native faults, and it puts the produced bytes across a pipe from the image they must become); applying to main's image directly (cheapest, and its failure is invisible — the wrong document is well-formed); refreshing after every command (ADR-0032's rejected option restored to spare a serialise already performed); keeping a pdf-lib session across commands (buys nothing, since `PDFDocument.load` re-parses, and costs exactly the question above); the bus inferring shape from the return value (an adapter that forgets its return becomes a document that silently stops updating, so the shape is declared and derived from one table). | §2's *"A mutation reaches the screen through the view model, not through the bytes … a `DocumentRecord`'s bytes are `readonly` and **a command never replaces them**"*, and [ADR-0032](DECISIONS/0032-the-view-model-is-a-scoped-query.md)'s *"Rejected: refreshing main's canonical image"* together with the trigger that row wrote against itself | [ADR-0039](DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md) |
| 2026-09-04 | **A dialog that collects arguments answers the command that opened it** (§7). `DialogEntry` was *id, lazy component, props schema* and had no way to produce a value: `mount` receives props and nothing else — no client, no close, no callback — so a body that wanted to apply a command had to obtain one from outside the registry. `docs/FEATURES.md`'s mutation-dialog gate row had named this gap since 2026-09-01 (*"what it could not build is a dialog that collects arguments a command then applies"*); the first such dialog is what fired it. An entry may now declare a **result schema**, the host hands the body a `resolve`, and `ask` returns a promise settling with the parsed result or `undefined` on dismissal. Three properties follow: the command registry stays the **only** place a mutation is wired; the gate is **structural**, since a dismissal produces no value to apply rather than a branch someone must remember; and the value coming out is validated by a schema exactly as the value going in is — Decision 7's *"the one surface with no other error path"* running in both directions. `resolve` is deliberately **not** a prop. **Rejected: a callback in the props**, which puts a function inside a `.strict()` validator whose whole purpose is checking what reaches the body — `z.custom<Fn>()` accepts anything callable, which is B7's `any` argument one layer down; **a context holding the client**, read by the body, which is the second wiring place §7 exists to forbid and makes every dialog body a potential mutation site; **a `confirm` on the entry**, which needs the client at declaration time, before the composition root exists — the ordering that keeps `flush` off `EngineSessionSource`; **a second command that runs when confirmed**, two entries for one feature where the second has no placements and must never appear in the palette; **keeping `show` beside a new opener**, two ways to open a dialog, which is B3a's shape — `ask` replaces it, and an informational dialog declaring no result settles `undefined` exactly as its callers ignore `void` today. | §7's dialog registry row, which read *"id, lazy component, props schema \| one mount point, one focus trap, one Escape/backdrop handler"* | [ADR-0038](DECISIONS/0038-a-dialog-answers-the-command-that-opened-it.md) |
| 2026-09-04 | **Invariant 18 clause (ii)'s mechanism is chosen: forward replay by re-applied intent, with a checkpoint as a starting point rather than a requirement.** Both of the clause's triggers had fired. `CheckpointRestoreNotBuiltError`'s two stated reasons were each stale: the session's owner *"is `DocumentService`'s question"* was answered by this log's own 2026-08-28 row — the owner is the supervisor — and the replay §4 describes is **empty for every terminal entry**, because `CommandBus.execute` holds the only `Checkpoint` mint, takes one strictly before `apply`, stores it on the `terminal` variant alone, and `CommandLog.entries` is the applied prefix, so the tail entry's own checkpoint *is* the state undoing it must produce. That property expires as a **compile error** rather than silently: a checkpoint stored anywhere else needs a type change, and every reader of `entry.checkpoint` stops compiling. So undo of a terminal entry needs no replay mode, which is why it is buildable while recovery-from-a-rebuilt-session is not yet built. **The second trigger fired silently on 2026-09-03** — `document.close` was declared at `channels.ts:545` while this clause still counted ten channels and no close — which is why an event-keyed claim now belongs on a `docs/FEATURES.md` row. **Three components, three concerns:** the bus decides *that* a restore happens and *which* checkpoint (it holds the only `CommandWriter` mint and is the log's only reader); `DocumentService` writes the bytes (it owns them); the supervisor grants the destination, opens the new session, closes the old and holds the new. The supervisor receives a **writer, never the bytes**, so ADR-0021's *"the only way anything outside this service can obtain a document's bytes — and it does not obtain them"* keeps its no-exception form. **Rejected: the service selecting the checkpoint off its own log**, tidier and rejected because it makes a second component compute which entry undo is at (B3a, the `git diff --name-status` shape); **handing the supervisor the bytes**, one reference and no measurable cost, rejected because the exception is free to avoid; **the bus opening the session**, which needs a path the kernel may not name and makes the bus per-document, undoing ADR-0009's composition decision; **computing an inverse from the command**, §3's named defect; **making `deletePages` invertible instead**, which is a byte image produced by hand per command and leaves the refusal standing for every Track F command behind it; **dropping the terminal entry**, which makes undo unredoable and gives the cursor two meanings. **The schedule is not chosen and the exposure is stated:** a host death still loses every command since the last save, with no refusal available to it. | Invariant 18 clause (ii)'s *"The mechanism … is NOT CHOSEN HERE, deliberately"* and its two triggers, and its *"declares **ten** channels and no close (counted 2026-09-01)"* | [ADR-0037](DECISIONS/0037-checkpoint-restore-and-the-replay-that-is-not-needed.md) |
| 2026-09-03 | **The error boundary is the one class component** (§10.5a). React declares `getDerivedStateFromError` on `StaticLifecycle` alone and ships no error-boundary hook — read 2026-09-03 from `node_modules/@types/react/index.d.ts:1225` at `@types/react` 19.2.18, against `react` 19.2.8 — so the feature cannot be built as a function component. Exactly one module, `packages/ui/src/ErrorBoundary.tsx`, may declare a class, confined by `monstera/no-class-components` the way the `any` adapters are confined. **Rejected: `react-error-boundary` 6.1.4**, which does not remove the class but relocates it and adds a production dependency — the i18n row measures one such dependency taking the tree 39 → 114 packages, and it would put the fallback's reset behaviour behind someone else's API at the point this build wants its own guarantee; **`createRoot`'s `onUncaughtError`**, which is a `void` reporting callback and cannot render, so substituting it yields a log line and a blank screen — finding AAAAAA-4 at application scale; **no boundary**, where the same declaration says the entire component tree unmounts; **relaxing B7 generally**, which the rule's own text forbids by name. The recovery guarantee — same document, same page, same zoom — comes from mounting the boundary **below** the state holding those three, not from restoring them. | `BUILD-PROMPT.md` B7, *"React function components only"* | [0036](DECISIONS/0036-the-error-boundary-is-the-one-class-component.md) |
| 2026-09-02 | **`main` never holds a document's extracted text, and search is a per-page query** (§9.17). The `main` clause named two things — canonical bytes, and no parsing — and a document's extracted text is a third: produced by the engine host, handed back, governed by neither half of the sentence. So the first channel that could break invariant 11 would have settled the question by accident. **Measured** with `scripts/research/textRetention.mjs` against a *text-heavy* document, which is the shape the perf corpus lacks — its 200 MB fixture is one image, and a budget argued against that says nothing about a file that is all words: **3.56× the file size at 40 pages and 3.59× at 200**, the ratio stable across a 5× change and the per-page figure falling as `1/N`. `main` already holds the canonical bytes at 1.00×, so retaining the text takes it to **4.59× against a 1.5× ceiling** — over three times the budget from the text alone, and transient does not help because the budget measures peak. Text is therefore read a page at a time, searched and dropped, with what is resident bounded by the **largest page**; the channel carries a **bounded** match list with truncation reported rather than implied, since an unbounded one is document-scaled by another name. **Rejected: retaining it in `main`** (dead on the arithmetic, and it would have made this very sentence false in a way no check could catch); **extracting the whole document transiently** (fails identically — a peak, not a residency — and reads as the cautious middle); **caching it in the engine host**, whose budget is 3 GB (nearly free, and it makes the host stateful about a *query*, whose invalidation is a second version question beside the one `DocVersion` answers); **a channel returning a page's text for the renderer to search** (moves the residency across the boundary, and puts a second extraction path one step from existing — Part E2's K.0); **an unbounded match list** (document-scaled for a common word). A document-wide search is N round trips, which is the design rather than a cost to reduce: the row specifies *cancellable background indexing*, which needs a per-page grain to cancel at. **Not measured and named as such:** the round-trip latency of that search across a large document. | §9.17's `main` clause, which read *"**`main`** holds canonical bytes and never parses, so exceeding its budget means parsing crept back in"* and named nothing else `main` may hold | [ADR-0035](DECISIONS/0035-extracted-text-is-never-resident-in-main.md) |
| 2026-09-02 | **The text substrate owns the engine's stext OPTIONS and implements no clustering of its own** (§3.2). Part E2 has one kernel module cluster glyph runs into lines and blocks, tuned against a corpus score with constants that change only with a score in the commit message. Measured on MuPDF 1.28.0 through the new `mz_stext_json` export, against fixtures whose ground truth is a property of the generator rather than of any clusterer — and whose two columns share every baseline, since staggered ones are handled correctly by the broken version and separate nothing. **The engine's lines never merged across the gutter at 268pt or 60pt**, so a line clusterer here would be a second opinion about a question MuPDF answers correctly (B3a). **`FZ_STEXT_SEGMENT` turned row-major reading order into column-major at both widths** and left single-column prose unchanged, so a block clusterer would be a second opinion too. **`FZ_STEXT_TABLE_HUNT` split a prose line in two**, inventing a table, and undid `SEGMENT`'s ordering — so it is off, per-consumer, and owes its own reading to whichever feature turns it on. E2's *purpose* is met and met harder: there is no algorithm for a second consumer to copy, and the K.0 regression it names becomes **a second set of stext options anywhere**. The accuracy score survives with a changed subject — it scores the flag choice against ground truth, which is what a MuPDF upgrade would move and nothing else in the build would notice. **Rejected: implementing the clustering as written** (the authority answers it, and a partial reimplementation is dangerous precisely because it agrees most of the time); **taking MuPDF's lines and clustering blocks ourselves** (reading order is what block grouping is for, and `SEGMENT` already produces it); **`TABLE_HUNT` on globally** (wrong for the common case); **no module at all** (each consumer would choose its own flags, and the flags demonstrably change the answer); **deferring for a real-document corpus** (the question is whether the grouping is usable, and fixtures with known ground truth settle that more sharply than documents whose correct answer nobody knows). | `BUILD-PROMPT.md` Part E2's mechanism — *"Line clustering is implemented exactly **once** … tuned against the fixture corpus with a measurable accuracy score (constants change only with a corpus score in the commit message)"* — and the open half of [ADR-0013](DECISIONS/0013-pdfa-export-and-text-extraction-engines.md), which left *"whether that geometry is sufficient for columns and tables"* unexecuted | [ADR-0034](DECISIONS/0034-the-text-substrate-owns-the-engines-options-not-its-own-clusterer.md) |
| 2026-09-01 | **Invariant 18 clause (ii)'s deferral premise is corrected: the loss path has TWO routes and one of them has a caller today.** The clause read *"until it does, the loss path has no caller … that is why this clause is deferrable at all"*, naming only `document.close`. `onEngineHostEnded` rebuilds a dead host's sessions in each surviving document's lane ([ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9c), and the same day's §2 correction records that nothing replays the command log onto a rebuilt session — so a host death loses every command since the last save with no close anywhere in it. **This is the sweep the §2 amendment owed and did not run** (NNN-4's shape): the claim became false the moment §2's replay was found missing, in a clause no commit in that range touched, so nothing range-scoped could reach it, and the citation resolved throughout. **The deferral stands and its stated ground is replaced, not repaired.** *No caller* was never why a mechanism could not be chosen — it was why nothing was being lost meanwhile, and that comfort is withdrawn. The mechanism remains unchoosable while §4 declares `reapply-intent` and `stored-effect` and only the first exists; `CheckpointRestoreNotBuiltError`'s deletion is the trigger that closes it. **The exposure is stated rather than fixed:** live, bounded to a host death, and with **no refusal available to it** — `recycle` may refuse a document whose log holds entries because recycling is optional, and a dead host must be rebuilt for. Clause (i) is untouched, being a property of a poisoned document whatever the route. | Invariant 18 clause (ii)'s second trigger, which read *"**Until it does, the loss path has no caller**: nothing in the shipped application can drop a document's record … That is why this clause is deferrable at all"* | — (a correction of a premise; the restore mechanism itself is still owed an ADR, and [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9c is where the second route is decided) |
| 2026-09-01 | **§2's *"Reopening replays the log"* is corrected to a requirement that is not yet met.** Nothing replays it: `openEngineSession` writes the canonical image and opens a session on it, there is no replay anywhere in the repository, and `document.viewModel` reads page geometry from the **session** — so a rebuilt session is the document as of its last save while the log says otherwise, visibly, about a rotation the user made. **Found by building invariant 22's capability and asserting its precondition rather than assuming it**, which is what ADR-0023 §6 asks of every property that becomes a proof. The sentence was a statement of design in the present tense, and it made the conditional above it look discharged: invariant 22's condition is that no mutation exists **only** on the handle, which the log satisfies, and the recovery that makes the condition useful is the replay — two halves, one built. **What binds meanwhile:** `DocumentService.recycle` refuses a document whose log holds entries and names the gap, so the unsafe rebuild is unreachable rather than merely undocumented. The **host-death path has no such refusal available** — a dead host must be rebuilt for — so [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9c loses unsaved commands from the session today, which is stated here rather than left to be discovered. **Not fixed here, deliberately:** replay is a decision about how each command's declared `replay` mode is re-applied — §4 declares `reapply-intent` and `stored-effect` and only the first exists — and choosing that against two seams that do not exist is the retrofit B4 forbids. | §2's *"It is safe because the truth lives in main: canonical bytes plus the command log. **Reopening replays the log.**"* | — (a correction of fact; the replay mechanism itself is owed an ADR) |
| 2026-08-30 | **The view model is a QUERY scoped to the pages the renderer draws, not a delta the command returns** (§2). Finding OOOOO-1, measured 2026-08-30: a `DocumentRecord`'s bytes are `readonly` and a command never replaces them — the mutation lands in the engine session, so `document.readRange` serves the pre-command document for the life of an open file and a rotate can never reach the screen through bytes. Measured as an **equality**: a rotate MuPDF applied answers the byte length `document.open` reported. The first reading of that was a B4 about refreshing main's image — a full serialise per command, 2.00× against a 1.5× ceiling — and it was wrong by taking one of §2's two routes for the only one. §2 already names the other: a rotation is a page transform, and §3.2 already says PDF.js renders and is never a source of truth. Half of §2 had simply never been built (`grep -rl "viewModel\|ViewModel" packages apps` returned nothing). The fact the route rests on is **executed rather than declared** — `proof:viewportrotation`, six cases against a fixture authored with `/Rotate 90`, because at zero absolute and additive are the same function: `getViewport({ rotation })` **replaces** the page's own rotation, so the model carries where a page ended up rather than the turns a command applied. **Rejected: the delta §2's own sentence names** — not on cost, but because it needs somebody to know *which pages a command moved*, and that knowledge does not survive its second command: `deletePages` re-indexes and changes the page count, a text edit is not a transform at all. Its purpose — a bounded payload on the command path — is met more directly by scoping the query to what is displayed. **Rejected: refreshing main's canonical image**, the expensive first reading, which also answers a question nobody had. **Rejected: an unscoped model per version**, which is L11's defect the moment anything re-reads it. **Rejected: a renderer that keeps its model and applies a delta**, since the parser is discarded on every bump and there is no retained base. **A trigger is written into `docs/FEATURES.md`:** the first command whose effect cannot be expressed in the view model puts the byte-refresh question back, and this rejection is not evidence against it then. | §2's *"bumping `DocVersion` and returning a view-model delta"* — a clause `document.execute` had already diverged from before this range, which no range-scoped sweep could reach (finding PPPPP-3) | [ADR-0032](DECISIONS/0032-the-view-model-is-a-scoped-query.md) |
| 2026-08-29 | **The renderer reads the document by demand-paged byte ranges; no snapshot crosses** (§2). Three options were on the table — serialise, transfer detached, chunk — and all three shared a premise nobody had checked: that the whole document crosses. `pdfjs-dist@6.2.108` exports `PDFDataRangeTransport`, whose `requestDataRange` is abstract, so the renderer asks and main answers out of the canonical image it already holds. Measured 2026-08-29: opening `perf-image-200mb.pdf` (209,105,721 B) and producing page 1 crosses **7,779,129 B — 3.72%** — in 42 requests; the hard shape is the dense fixture at **29.52%** of 26 MB in 115 requests, because 127,082 objects spread the cross-reference structure across the file. **The transport is bound to one `DocVersion`** and a range for any other is refused, since a stale offset answered from new bytes assembles a document from two versions. Three things the probe settled rather than assumed: a range **must be answered in exactly one `onDataRange` call** (splitting a 5 MB range throws — so the transient copy is bounded by the largest single object, 5,111,808 B measured, not by a constant we choose); `disableAutoFetch` and `disableStream` are **not** load-bearing, because the transport supplies no progressive data and the streaming path is therefore unrepresentable rather than switched off (B5); and the modern build cannot load outside a browser. **Rejected: serialising `record.bytes`** — a second image in `main`, 1.00x becoming 2.00x against a 1.5x ceiling, measured by `perf:gate`. **Rejected: transferring detached** — respects the budget and defeats [ADR-0021](DECISIONS/0021-the-canonical-image-is-retained.md), leaving invariant 18 nothing to reopen from. **Rejected: chunking**, which was the leading candidate before the transport was measured and is demoted rather than deleted: it bounds the transient copy and still crosses 100% per version, leaving the renderer holding a whole second image so that the renderer's ceiling scales with document size. **Rejected: raising the budget**, refused by [ADR-0025](DECISIONS/0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md) before this question was asked. Round-trip **count** is measured and round-trip **latency** is not; that is the first thing to measure once the seam has a real caller. | `BUILD-PROMPT.md` Part C2's *"**one byte snapshot per DocVersion**, transferred as a detached ArrayBuffer for PDF.js to render from"*, and §2's own restatement of it | [ADR-0031](DECISIONS/0031-the-renderer-reads-the-document-by-demand-paged-ranges.md) |
| 2026-08-29 | **Invariant 18 is split into a property that binds today and a mechanism that is deferred with named triggers.** Decision 9a poisons a document at two consecutive engine failures and gives it *no reopen*, which makes invariant 18's stated recovery — *"killing the host, restarting, reopening from the last-saved bytes, replaying the log"* — unavailable for exactly the document that most needs it. The sentence was not wrong when written; ADR-0023 arrived after it and took away its second attempt. **The amendment is LATE and that is finding BBBBB-1**: the save pipeline landed first, and the collision was found by `sweep:prose -- "the save pipeline"` run for an unrelated reason, not by any check. Clause (i) is statable with nothing built and is therefore stated rather than deferred — retain the log, leave the file untouched, refuse rather than close, tell the user — because a deferral that swallows the statable half is how an invariant quietly stops binding. Clause (ii) is deferred and **takes no candidate**: choosing a restore mechanism now would fix a design against two seams that do not exist, which is the retrofit this project exists to prevent (B4, B6). Its triggers name code sites rather than events, which is the class fix for BBBBB-1 — `CheckpointRestoreNotBuiltError` and the channel table — so the trigger fires where someone is already reading. **Rejected: resurrecting the poisoned session**, which is not available to reject in the ordinary sense, since [ADR-0009](DECISIONS/0009-document-identity-and-the-command-log.md) §7 removed resurrection by construction. **Rejected: deferring the whole invariant** until checkpoint restore lands, which would leave a poisoned document's guarantee unstated for the entire interval in which it is the only guarantee there is. | Invariant 18's recovery sequence, which read as unconditional: *"a save failure is answered by killing the host, restarting, reopening from the last-saved bytes, replaying the log, and telling the user what failed"* | [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9a, which removed the reopen |
| 2026-08-28 | **The engine session's owner is the supervisor, not `DocumentService`** (§2). The move itself happened at [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9, which put the sessions and the failure count on one per-document entry *"precisely so the count and the sessions cannot acquire separate owners"*. It was forced and correct — `DocumentService` is in `packages/kernel` and cannot create a remote session, which needs Win32 and a pipe the kernel may not name. **This amendment is LATE, and that is the finding (KKKK-5)**: Decision 9's opening quotes §2's sentence and checks it, deliberately and explicitly, for the **lifetime** clause only — *"session lifetime needs no amendment"* — and is right about lifetime, while ownership travelled with the sessions and no document said so. A four-clause sentence checked for one clause is three unchecked claims, and the check that was run is what makes the other three feel examined. No range-scoped sweep could have reached it: no commit ever changed both the sentence and the code that refuted it, and the citation resolves to a document that says the opposite, so every link check passes over it (UU-1). `DocumentTeardown` is what keeps the entry's lifetime the record's, since `DocumentService` remains the only component that knows a record ended. | §2's per-document ownership list, which read *"canonical bytes, **lazily-created engine handles** (invalidated together on any mutation), the command log and checkpoints, and the originating `FileHandle`"* | [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) Decision 9, where the move happened |
| 2026-08-28 | **`main` legitimately holds the process-creation binding, and §9.17's argument for its baseline is amended to say so** (§9.17). ADR-0022 makes `main` the process that creates a contained engine host — `CreateProcessW` suspended, a job object, an AppContainer token — and that requires an FFI binding in `main`, which the same sentence that derives `main`'s budget assigned to `mupdf-host` by name. The budget is not a limit with a rationale attached; the rationale is what derives it (ADR-0025), so weakening the argument silently weakens the budget silently. The permission is bounded by **two library names**, `kernel32.dll` and `advapi32.dll`, rather than by *"the binding it needs"* — a hole the next reader widens by arguing about need, where two names are a set somebody can be wrong about in public. Invariant 20 is untouched: what `main` may load is the operating system's own libraries through an FFI loader, and MuPDF in `main` remains forbidden by name. `mupdf-host`'s clause stops saying *"also"*, which had acquired a second meaning — *and `main` does not* — and was the half of a compound claim that goes stale without looking wrong. The surface is imported **statically**: ≤2.7 MB measured, against 43.7 MB for a Node-mode helper (~16×) that merely moves the FFI to a process §9.17 does not name, and against a lazy import rejected because a session is created at *open*, `baselineFor` measures every role against a document, and **no role measures composed `main` at all** — so the deferral would protect a state no instrument observes. **A second amendment is owed to this same clause and is named in it**: ADR-0025's `mupdf-host` baseline, blocked on host readings across days through the real host. | §9.17's `main` clause, which read *"`main` runs the language runtime and nothing else"* and assigned the FFI binding to `mupdf-host` by name | [ADR-0028](DECISIONS/0028-main-holds-the-process-creation-binding.md) |
| 2026-08-16 | Start screen and title bar use the supplied composite logo as-is; the separate circular-mark-plus-wordmark treatment is withdrawn (§10.3). | `BUILD-PROMPT.md` Part M3 "circular leaf logo, the Monstera wordmark" and Part M8's interim-placeholder step | [ADR-0002](DECISIONS/0002-brand-mark-treatment.md) |
| 2026-08-16 | Page reorder and form flattening move to MuPDF; field creation and content composition move to @cantoo/pdf-lib; pdf-lib removed; `rearrangePages` banned; §3.1 lifted. | `BUILD-PROMPT.md` Part C3's page-reorder and form-flatten rows and their stated justifications | [ADR-0006](DECISIONS/0006-engine-capability-spike-results.md) |
| 2026-08-16 | Token roles carry five categories and declare their permitted surfaces; `--border` splits into `--border-control` (3:1) and decorative `--border`/`--border-soft` (exempt) (§10.2). | `BUILD-PROMPT.md` Part M2's two-way "text-bearing or fill-only" role typing | [ADR-0003](DECISIONS/0003-token-role-typing-and-declared-pairings.md) |
| 2026-08-16 | The memory budget is stated **per process** with an absolute ceiling on each — main ≤ 1.5× and ≤ 1.5 GB, MuPDF host ≤ 6× and ≤ 3 GB as a containment limit, renderer provisional and two-term. Stage 0 exit is gated on the three budgets. *(This row originally also recorded a two-term heap model and an admission gate reading both terms; ADR-0007's own correction withdrew them the next day as WASM artefacts — see the 2026-08-17 row below.)* | `BUILD-PROMPT.md` Part G's "assert peak RSS < 1.5× file size" as a single whole-application number | [ADR-0007](DECISIONS/0007-memory-budgets-and-the-document-size-ceiling.md) |
| 2026-08-16 | Save mode is chosen by the **purpose** of the save: never incremental for removal, always incremental to preserve a signature, full rewrite otherwise (§4, §9.19). | Nothing in the founding record — Part C4 states one pipeline and is silent on mode | [ADR-0008](DECISIONS/0008-save-mode-is-determined-by-purpose.md) |
| 2026-08-17 | MuPDF is reached through a **native shared library bound with koffi** behind a thin C shim, not through WASM; `mutool.exe` is not shipped; one held document handle per `DocId` in a utility process; the two-term memory model and admission gate are withdrawn; §8 now separates native code we build and statically link from prebuilt binaries we download, and the AGPL source offer covers the MuPDF version, our build configuration and the shim source (§2, §3, §8, §9.17, §9.20, §9.21). | `BUILD-PROMPT.md` Part C3's WASM assumption and Part J's bundled `mutool.exe` | [ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md) |
| 2026-08-27 | **A declaration is not an implementation, and a package's public surface carries no native binding** (§1, §3.2). Importing `@monstera/kernel` cannot load native code; the engine adapters are reached through `@monstera/kernel/engine`, from the process that runs them. And what a command *is* is declared in a module that imports no implementation, with the functions composed on in a second layer — one declaration, two layers, never two tables. Measured 2026-08-27 in a bare Node process: the barrel **+41.7 MB** over bare against the adapter's **+46.0 MB**, so the barrel was binding the library, and `commandBus.js` **+40.1 MB** by a second route while `documentCommands.ts` takes a third. Every routing consumer reads `spec.writer` and nothing else — `apply`/`capture`/`invert` have gone through the registered writer since ADR-0023 Decision 10 — so the value import bought routing and paid for a native binding, and had done since that decision landed. Rejected: keeping the barrel and importing narrowly (the rule was already there and the exposure still reached `main`'s baseline through `import { type X }`'s emitted `import {}`, in the file whose header documents that trap); a dynamic `import()` inside the barrel (hides the cost, moves the load to a moment nothing chose, and makes the export asynchronous for every caller); splitting the package (encodes the wrong axis — ADR-0024 established that the axis is which **mode** a module runs in, and these run in one package and two processes). | §1's package map, which stated what each package may import and never what its surface may export; and §3.2, which had no rule separating a command's declaration from its implementation | [ADR-0026](DECISIONS/0026-a-declaration-is-not-an-implementation.md) |
| 2026-08-18 | Opening a document runs none of its content, and an engine host contains a compromise rather than only a crash (§9.24, §9.25). Both land before the components they constrain, per the sequencing resolved the same day. | Nothing in the founding record — Part K is silent on active content, and Part C3's process split addresses faults rather than containment | [ADR-0017](DECISIONS/0017-the-security-substrate.md) |
| 2026-08-21 | **The renderer's Content-Security-Policy is pinned as invariant 27** — the exact eleven-directive list, with this document as the writer of record and `apps/desktop/src/windowPolicy.ts` as the derived form, checked in both directions by `proof:rendererpolicy` against a running Chromium (§2, §9.27). `style-src`'s `'unsafe-inline'` is dropped in the same commit rather than pinned, because nothing needs it and an unproven grant that arrives before the pin is never argued for afterwards. | `BUILD-PROMPT.md` Part C2's "CSP set" as one item in a configuration list, and §2's own line which repeated it | [ADR-0019](DECISIONS/0019-the-renderers-csp-is-pinned.md) |
| 2026-08-22 | **The engine hosts are processes this application creates, not Electron utility processes** (§2, §5, §9.25, §9.26). Invariant 25's (c) and (d) are supplied by an AppContainer, which `utilityProcess.fork` cannot create, so the containment is a property of the creation route — measured, including a native `CreateFileW` refused `ERROR_ACCESS_DENIED` and a loopback connection refused, with the engine still running inside. The host contract crosses a DACL'd named pipe and registers into `packages/contract`'s discipline rather than beside it; the host body lives in `packages/kernel`, which answers invariant 26's third case by placement instead of a fourth clause. | §2's `utility: mupdfHost` / `utility: pdfiumHost` topology, which ADR-0010 introduced; and §9.25's "policy before mechanism" | [ADR-0022](DECISIONS/0022-the-engine-host-is-a-process-we-create.md) |
| 2026-08-18 | **Distribution is the Microsoft Store only.** No direct download exists; the website's download button links to the Store listing. The two-flavour seam is kept — flavour switch, `WebUpdateProvider` registered with no implementation, signing certificate as an empty config value — so a signed direct download is later a config change rather than an amendment. Updates are Windows'; `StoreUpdateProvider` adds a static-manifest version check that sends nothing, an in-app indicator linking to the Store, and a settings toggle (§8). | `BUILD-PROMPT.md` Part J's two-flavour distribution with a direct download, and its self-update path | [ADR-0018](DECISIONS/0018-distribution-is-the-microsoft-store.md) |
| 2026-08-25 | **Execution mode is a placement axis, and `packages/nodemode` is the Node-mode side** (§1, §9.26). The map classified by what a package is *about*; this is the first module where subject and mode disagree — the engine host's reader is Win32 pipe plumbing for the shell that executes where the shell's API surface does not exist. Measured: a `worker_threads` Worker inside Electron main has `process.versions.electron` set, `process.type` undefined, and `import('electron')` yielding a module with **no `app`**, against main's control in the same run — the fourth failure of the `apps/desktop/src/` proxy and the only one where the import SUCCEEDS. A sixth package, not in `MAY_IMPORT_ELECTRON`, so the specifier is a red build with no rule to remember (B5). Harness and probe files are in scope by the same test. `packages/kernel` was rejected on subject rather than on mode: a Windows-only reader there breaks §1's own reason for the kernel's Electron-free property. The engine host body is unmoved and stays in `packages/kernel`. | §1's one-axis repository map, and invariant 26 answering each occurrence by moving one file rather than stating where Node-mode code goes | [ADR-0024](DECISIONS/0024-execution-mode-is-a-placement-axis.md) |
| 2026-08-26 | **A baseline budget is derived from what it must catch, and `main`'s becomes `base 80 MB`** (§9.17). A baseline budget sits above the honest measured fixed cost of every role it governs and **below that cost plus the smallest regression it exists to detect**; outside that window it is not a loose limit but one that cannot fail for its stated reason. `96 MB` was argued and never measured — its own commit says *"the budgets are argued rather than fitted"* — and landed within a megabyte of a bare interpreter plus the whole kernel barrel. Measured 2026-08-26: bare Node **55.0 MB**, `+mupdfWriter.js` **+39.2 MB**, the barrel **+48.8 MB**; `main-service` clean **63.4/63.5 MB**, and with the barrel accidentally loaded **98.1/98.6 MB here (gate FAILS) against 92.0 MB on the runner (gate PASSED)** — build-dependent, so the exposure was caught by `proof:perfbudget`'s variance-sensitive control rather than by the budget. Rejected: fitting the limit to today's measurement; deriving it from a bare-interpreter reading taken in the same disturbed environment, which reintroduces exactly the blindness the baseline term exists to remove. | §9.17's `base 96 MB` and its argument-only derivation, which states the lower bound and no upper one | [ADR-0025](DECISIONS/0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md) |
| 2026-08-26 | **A channel's DEFINITION lives where its schemas may live; the shared thing is the discipline** (§5). `packages/contract` defines every *renderer-facing* channel exactly once; the engine host's channels are declared in `packages/kernel` and still go through `channel()`, `wrapHandler` and `frame.ts`. Forced by a rule the contract package already states about itself — `commands.ts`: inverses "stay kernel-only: they carry structural prior state the renderer must not see" — and the host's `capture` channel answers with exactly that prior state, so its result schema cannot be declared in the package the renderer imports. Rejected: declaring it in `contract` anyway (breaks that rule at the only boundary it was written for); and a `contract`-side factory taking the prior schema as a parameter (splits one channel definition across two packages to preserve a sentence, and is an abstraction with one caller). | Part C5's "defines every channel once (zod schema per params/result)", and §5's unqualified restatement of it — both predate any non-renderer channel | [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) |
| 2026-09-08 | **§3's claim that MuPDF is reached natively is corrected to an open decision, and invariant 24's mechanism was scanning the wrong artefact.** The paragraph read *"MuPDF is reached natively, as a shared library built from source and bound with koffi behind a thin flat-C shim … never as WASM"*. Measured: every MuPDF consumer in `packages/kernel` imports the bare specifier `mupdf`, which resolves to the npm package's `dist/mupdf-wasm.wasm` — **nineteen non-test modules**, against **zero** references to `monstera_mupdf` anywhere under `packages/` or `apps/`. The shim is built, is 39.4 MB, is scanned by four security proofs, and is loaded by nothing the product runs. **A compound claim whose live clauses vouched for its dead one:** the held handle and *never by spawning `mutool`* stayed true throughout, which is why the sentence survived review. `docs/JOURNAL.md`'s finding AAAAAA-1 had already recorded that structured text reaches the npm package — as a fact about one shim **export** being uncalled — and nobody asked what it implied about §3's own sentence, which is NNN-4's hole exactly: no range ever touched both the claim and the code that refutes it. **ADR-0010's decision is NOT withdrawn**; what is recorded is that it is unbuilt for the document pipeline, and which side moves is an owner-level decision owed an ADR. **One consequence is closed in the same commit:** `proof:activecontent` now also scans the engine the application's own import **resolves to**, with the target derived from that resolution rather than written down, and with both controls; the answer is the same on both binaries, which is why this is recorded rather than quietly extended. | §3's *"**MuPDF is reached natively** … never as WASM"*, and invariant 24's mechanism, which named "the shipped binary" and read only the shim | — (a correction of fact; the reach decision itself is owed an ADR) |
| 2026-09-01 | **A ratio budget governs a process that HOLDS bytes, and `mupdf-host`'s multiple is withdrawn** (§9.17). Its `6x` was exceeded by the real host on both content shapes where the model `perf:gate` asserts against cleared them, and the two breaches disagreed about which document was expensive — 6.26x cost 1.34 GB where 7.83x cost 284 MB, ranking the documents in the opposite order from their cost. A ratio against file size states something about a process that holds a copy, which is why `main`'s stands; the host parses, where cost tracks content shape. The absolute is enforced by the job object and read back off it (invariant 25(b)); the multiple had no mechanism and could not have one. `memoryBudgets.mjs` gains a parsed two-term state and **refuses** a `mupdf-host` line that restores the multiple, so the withdrawal is a decision with a mechanism rather than a fact about today's text. Gives up amplification detection — a 1 MB file parsing to 2.9 GB now clears every term — which is stated in the ADR beside the open question of a term keyed on object count. Rejected: raising the number (§9.17 forbids it in terms, and 7.83x is the larger of two documents rather than a ceiling). | §9.17's `mupdf-host = 6x, 3 GB, base 128 MB`, whose multiple this document already recorded as "not yet derived" | [ADR-0033](DECISIONS/0033-a-ratio-budget-governs-a-process-that-holds-bytes.md) |
| 2026-09-08 | **WHERE the engine is instantiated is separated from WHICH engine is reached, and answered: the contained host, never `main`** (§3). Measured by an observed run rather than read off the module graph — `packages/kernel/dist/index.js`, the specifier `apps/desktop` imports, loads 318 modules, none of them MuPDF's, and instantiates no WebAssembly; `hostEntry.js` loads `mupdf.js` and `mupdf-wasm.js` and instantiates 10,408,550 bytes; both controls separated on the same run. So **invariant 25's containment covers the process the document is parsed in**, and the reach decision recorded above is **not** a containment decision — it holds under either answer and must be taken on which engine this project wants to own. Two things are stated rather than left to be inferred. **Invariant 20's letter does not reach this**: it keeps *native code* out of `main`, and a WASM engine is not refused by that wording — what holds the line is ADR-0026's barrel discipline plus placement, guarded statically by `proof:kernelload` and now confirmed from a run. That is a gap in the invariant's **wording** rather than a live breach, and it is the shape that let content generation through in Stage 2: *native* is a proxy for *where a document is parsed*, and the product has already stepped outside it. And the run is the positive half nothing had — every existing check asserts main does **not** reach the adapter, none asserted the host **does**, which is 4b's *found nothing* sitting in a containment claim. | Nothing. It separates a question §3's 2026-09-08 correction left compound, and answers the half that was answerable | — (a measurement; the reach decision itself is still owed an ADR) |
| 2026-09-08 | **A ribbon placement's `group` is a `MessageKey`, not a `string`** (§7). The group's *caption* is what §10.3 puts on screen — *"captioned groups, hairline separators"* — so a plain string in that field is a visible user-facing literal that B9 puts in a catalogue, arriving through the one door the JSX lint rule cannot see: a variable. Nothing about the ribbon's own code looks wrong, and the string reaches the screen untranslated in every locale. **The alternative was worse in a way this seam exists to prevent:** a `Record<string, MessageKey>` inside the ribbon, mapping group names to captions, is a hand-maintained layout table owned by the surface — §7's own second wiring place, one field narrower. `MessageKey` keeps the declaration where it already is, on the command, and makes the untranslated spelling a compile error rather than something a reviewer has to notice (B5). **`SectionId` is untouched and stays a closed union**: a section is anatomy and its name is a display concern the ribbon resolves from a total record, where a ninth section fails to compile. The group stays free-form for the reason §7 gives — two features that never see each other's code must be able to interleave — and a `MessageKey` is free-form; it is a branded string, so `localeCompare` ordering and `Map` keying are unchanged. **Rejected:** leaving it a string and translating in the ribbon (the layout table above); a `groupTitle` field beside `group` (two fields that must agree, with nothing comparing them); and rendering the group id as its own caption (which is what the code did, and is how this was found). | §7's `Placement` snippet, which spelt `group: string` | — (a type refinement inside an existing seam; no ADR) |
| 2026-09-08 | **One host body, parameterised by engine — a second contained host is a generalisation of the first, never a copy of it** (§3). Written **ahead of `pdfiumHost`**, which is B4's whole point: `hostEntry.ts` imports `mupdfWriter` and `hostBody.ts` is typed `CommandExecution<'mupdf'>`, so a second host cannot be a registration into the seam as it stands, and bending it in place is what B4 forbids. **The pathology is the one that arrives by itself**: a second host is *the first host with a different import*, so copying is the cheapest edit at the moment somebody needs one — and what it duplicates is not plumbing but the pipe framing, the startup containment check, the session table, the failure classification and the shutdown ordering, five mechanisms whose copies would agree until one of them was fixed (B3). Three consequences, each a property the types already carry for one engine: the accepted **command schema is derived per engine** from the routing table (`CommandExecution<W>` binds the kinds to `KindsRoutedTo<W>`, so a command routed elsewhere is a compile error rather than a native library handed a pointer where bytes were expected); **each host owns its channel set**, in `packages/kernel` for ADR-0023 Decision 11's reason, because the payload schemas differ by construction; and **the containment is one problem**, since both hosts contain a native parser reached through koffi. **This amendment was not writable before 2026-09-08's reach decision** — a process containing a WASM sandbox and one containing a native parser are not the same containment problem, and the generalisation would have been over two different kinds of thing. **Rejected:** a second host body copied and edited (the five duplicated mechanisms above); one host serving both engines over one pipe (invariant 25 contains a compromise, and a breach of one engine would then hold the other's documents); and deferring the amendment until the feature needs it, which is the retrofit B4 exists to prevent. | Nothing. §3 has drawn two contained hosts since Stage 0; what it did not say is that the body serving them is one implementation | [ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md), corrected 2026-09-08 · [ADR-0023](DECISIONS/0023-how-the-contained-engine-host-is-built.md) |
| 2026-09-09 | **The MuPDF migration's size is 117 members, not 19 imports, and it does not gate Stage 5's editing rows** (§3). *"Nineteen non-test kernel modules import the bare specifier"* was written as what is not yet settled and was then read as the size of the work. Measured through `npm run proof:enginesurface`: the nineteen call **117 distinct MuPDF members** — `PDFAnnotation` 41, `PDFDocument` 20, `PDFObject` 20, `PDFWidget` 15 — against **24** C functions the shim exports, and the shim hands back an opaque handle representing no object model, by design. **Only four of the nineteen load an engine**; fifteen spell `import type` and are erased, so the count that reads like the work is a count of the lines that do not have to change, and what moves is nineteen module bodies against an ABI nobody has designed. The second half is the ordering: the editing rows are PDFium's by `BUILD-PROMPT.md`:257, PDFium's API is flat C needing no shim, and koffi drives it in research today — so they sit behind `pdfiumFfi.ts` and the second host, not behind this. Sequencing them after it would have parked five rows behind unrelated work. | Nothing decided. The reach ruling of 2026-09-08 stands unaltered; what is corrected is a size inferred from a sentence that was explicitly not settling it, and a dependency nothing had checked | [ADR-0010](DECISIONS/0010-native-mupdf-through-an-ffi-shim.md), corrected 2026-09-09 |
| 2026-09-14 | **`style-src` admits three hashes: the resizable-panel library's drag cursor** (§9 invariant 27). `@zag-js/splitter` 1.43.3 appends `<style>* { cursor: X !important; }</style>` on every drag, in every configuration, and `'self'` alone refused it — measured by `proof:rendererpolicy`. The line now carries the SHA-256 of exactly the three horizontal texts. Measured in Electron's Chromium: the hashed text is admitted and applies; the same text one space longer is refused; removing the `col-resize` source fails the admission case alone. | `style-src 'self'` alone (pinned 2026-08-21, ADR-0019) | [ADR-0066](DECISIONS/0066-the-splitters-drag-cursor-is-admitted-by-hash.md) |
| 2026-09-14 | **The status bar is a placement surface** (§7). §10.3 puts page navigation and a zoom cluster in the status bar, and §7's `Placement` had no surface for it, so its buttons could only be written into the bar by hand — the second wiring place. `status-bar` joins the union with a `cluster` (`navigation` or `zoom`) and a `side` (`before` or `after` that cluster's value control). The page field and the zoom slider take values and stay the bar's own controls, writing the state the commands change. | §7's `Placement`, four surfaces | [ADR-0067](DECISIONS/0067-the-status-bar-is-a-projection-around-two-value-controls.md) |
| 2026-09-15 | **The status bar's placement is discriminated by cluster, and gains `chrome`** (§7). §10.3's zoom order — zoom-out · slider · zoom-in · percentage · fit mode — has two of the bar's own controls with a command between them, which a two-valued `side` could not name, so the built bar deviated from the approved design. `zoom` now places `before` the slider, `between` it and the percentage, or `after` the percentage; `navigation` keeps `before` and `after`; `chrome` has no value control and no `side`, and holds §10.3's quick-toolbar toggle. The owner ruled the design stands and the type changes. | the 2026-09-14 row's `cluster`/`side` shape | [ADR-0067](DECISIONS/0067-the-status-bar-is-a-projection-around-two-value-controls.md) (correction 2026-09-15) |
| 2026-09-15 | **The start screen's placement names a slot** (§7). §10.3's start screen has three places with different presentations — one primary Open button under the hero, a grid of feature shortcuts, a footer — and `{ surface: 'start-screen'; order }` was one ordered list, so the screen could only draw every command alike or name `document.open` itself, the second wiring place. The member gains `slot: 'primary' \| 'shortcut' \| 'footer'`. About, Settings and the diagnostics log take the footer, since with no document the ribbon is not drawn; the hero, the recent list and the footer's text stay the screen's own content. | §7's `start-screen` placement, `{ surface; order }` | [ADR-0068](DECISIONS/0068-the-start-screen-projects-into-three-slots.md) |
| 2026-09-15 | **A colour is a settings schema kind, and its entry carries an unset title** (§7). The default style colour could be set only from the comment styles panel, which draws beside an open document, and ADR-0056 had excluded it from the Settings dialog because a colour typed as text offers no colour. The owner's ruling: a colour control in the dialog, as a new schema kind, through the registry. A colour schema is one the registry's colour constructor built — never recognised from a union's shape — and the dialog draws it as a checkbox for the no-choice value beside a colour input. The entry gains an **unset title** naming what no choice means for that setting, refused on a colour setting without one and on any other kind with one. The accent stays excluded: it can be refused on apply, and a dialog control would have to show that. | ADR-0056 Decisions 2 and 3; §7's Settings entry | [ADR-0056](DECISIONS/0056-the-settings-dialog-derives-a-control-from-a-schema-and-a-secret-is-write-only.md) |
| 2026-09-15 | **A sixth token category, `graphic`, for chrome drawn over the document** (§10.2). §10.2's *overlay-on-page* context obliges chrome graphics over the document — redaction marks among them — to 3:1 against `--page`, and ADR-0003's five categories had no way to declare a stored colour with that obligation: `boundary-control` carries the number and means a control's edge. The first caller is the solid redaction preview FEATURES row 131 owes; measured the same day, PDF.js paints a MuPDF Redact mark as an outline only, so the preview is chrome the renderer draws. `graphic` requires `@on`, is checked at 3:1, and never carries text; accent companions on the page stay derived. | ADR-0003 Decision 1's five categories; §10.2's category table | [ADR-0003](DECISIONS/0003-token-role-typing-and-declared-pairings.md) |
| 2026-09-16 | **Text in the high-contrast theme is held to 7:1** (§10.2). The owner's decision of 2026-09-15: every text-bearing role in `hc` clears 7:1 on every surface it may sit on, light and dark unchanged at 4.5:1. Measured 2026-09-16, the change is not where it looks: all twelve declared `text` pairs in `hc` already clear 7:1, and the colour that does not is derived — the primary button's label, solved by `useOnColor` against `--accent` at a 4.5 floor, 4.69:1 in `hc`. So the obligation is **one floor keyed by the theme in force**, read by `check:tokencontrast` and by every `onColor` caller carrying text, and a planted failure in the high-contrast run is what proves the check can fail. | `BUILD-PROMPT.md`:998's *"4.5:1 for every text-bearing role on every surface it may sit on"*, for the `hc` theme alone | [ADR-0003](DECISIONS/0003-token-role-typing-and-declared-pairings.md) (correction 2026-09-16) |
| 2026-10-31 | **The text layer places each letter where the engine reads it** (§3's writer-of-record table). The owner's approval of cloud run 29b's candidate A. The layer's lines have come from the kernel's structured text since 2026-09-08 while the table still gave the text layer, selection and search display to PDF.js; the row is split, rendering staying PDF.js's and the text layer becoming MuPDF's read, now with each letter's position, walked in the host beside the JSON `main` parses. The layer keeps one scaled element per line and takes a letter's side, and paints the selection, from those positions. Measured in runs 29 and 29b: today picks the wrong letter for up to 38 of 146 presses and nearly every press on a turned page; candidate A none, at today's cost per arriving page | the table's first row, which named PDF.js for the text layer | [ADR-0280](DECISIONS/0280-the-text-layer-places-each-letter-where-the-engine-reads-it.md) |
