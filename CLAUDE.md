# CLAUDE.md — operating rules for anyone (human or agent) working on Monstera

This is the **derived operational digest**: the short version you keep in your
head. It is not the law, and it is not the history. The stories behind each rule
live in `docs/JOURNAL.md`, the ADRs, `BUILD-PROMPT.md` Part K, and in this
file's git history — the full earlier text, with every incident it recorded, is
`CLAUDE.md` at commit 553be868. Go there for the *why it happened*; this file
keeps only the rule and its tell. Every entry in Part K is a mechanism someone
found instead of patching around: add to it; do not re-pay for it.

| Document | Status | Changed by |
|---|---|---|
| `BUILD-PROMPT.md` | **Immutable founding record.** Never edited after its first commit — with one exception, by the owner's decision of 2026-10-25: two benchmark lines that named another product were reworded to *professional standards* (`docs/ARCHITECTURE.md`'s amendment log). | nobody |
| `docs/ARCHITECTURE.md` | **Living law.** Wins wherever it diverges from the founding record. | B4 amendment, in its own commit, naming the founding clause it supersedes |
| ADRs and `docs/JOURNAL.md` | **Append-only records.** A correction is appended, dated; the text is never edited — with one exception, by the owner's decision of 2026-10-29: the owner's own user and computer names were replaced by placeholders in five files. `machineNames.mjs` refuses them at pre-commit. | an appended, dated correction |
| `CLAUDE.md` (this file) | Derived digest. | updated in the same commit as any amendment affecting it |

Three documents, one truth. If this file and `docs/ARCHITECTURE.md` disagree,
**the architecture document is right and this file is stale**; fix it in the
same commit. A digest that quietly widens or runs ahead of a rule reads as the
rule — that has happened here more than once.

---

## Rule 0 — read this before every fix

> **This app is going public for the whole world to see and read its code. When
> you hit a problem, a bug, or an issue, do not quickly find a workaround —
> investigate the root cause of the problem and fix it from the root. When you
> encounter an issue, your first intuition must not be a workaround; it must be
> investigation.**

- **State the mechanism in one sentence before you change a line.** If you
  cannot, you have not finished investigating.
- **A workaround is legal only when the root cause is proven to lie outside
  this repository**, and the commit message names the cause and says why.
- **Banned reflexes:** retrying with different flags until something passes ·
  `catch {}` that swallows the problem · special-casing the input that failed ·
  bumping a timeout · disabling the check that went red · widening a type to
  make an error disappear.
- **Fix the class, not the instance.** A repair made properly in one rule and
  left out of its siblings is the commonest half-fix here.
- **Be equally suspicious of things that work.** A green check that does not
  verify what it claims is worse than a red one.
- **When you present options,** first state whether the question itself is the
  right one. All the options can share a false premise.

---

## The process rules

- **B1 Root cause over symptom.** See Rule 0.
- **B2 Every fix ships a proof with a control case.** The control reproduces the
  original bug without the fix, so the proof fails if the guard is removed.
  Proofs run in CI.
- **B3 One writer per concern.** Any property of a document has exactly one
  component permitted to write it (the writer-of-record matrix). Many readers
  are fine.
- **B3a One resolver per authority.** Where a tool, format or service already
  defines how a question is answered (git porcelain, npm's resolution, a
  validity rule), exactly one module implements that answer and everything else
  calls it. **The finding is the second opinion, not the wrong one.** The remedy
  is never "be careful": make the rule a named thing with callers.
- **B4 Architecture change control.** If a feature cannot be built by
  registering into an existing seam — **STOP**. Amend `docs/ARCHITECTURE.md`
  first, in its own commit, with the rationale and rejected alternatives, then
  build. Amendment commit and feature commit are always separate.
- **B5 Make illegal states unrepresentable.** Prefer a type or capability token
  that cannot express the bug over a runtime check that catches it.
- **B6 Comment culture.** Comment only where the *why* is non-obvious; state the
  **mechanism**, never the history. **A figure carries the number, the date and
  where it was read. A label (orphan, flaky, build-dependent) carries the command
  that established it.** Without those it is a guess dressed as a measurement.
- **B7 TypeScript strict everywhere; `any` is an error.** React function
  components only; the one exception is `packages/ui/src/ErrorBoundary.tsx`
  (ADR-0036), enforced by `monstera/no-class-components`. All
  `eslint-plugin-react-hooks` recommended rules are errors (`proof:lintrules`).
  `any` is confined to one typed adapter per native boundary (`mupdfRaw.ts`,
  `pdfiumFfi.ts`).
- **B8 Commit discipline.** Commit after each working, proven unit. Bump the
  version on every packaged build; never reuse a number within one package
  identity (test and Store are two identities). Never build installers unless
  asked. Never commit binaries.
- **B9 i18n and a11y are substrate.** No literal user-facing strings in JSX
  (lint). Every dialog uses the one `<Dialog>` primitive.
- **B10 Develop in public.** Every push is permanent. Never commit a secret, a
  binary, or an unvetted fixture. **Never force-push or rewrite published
  history on `main`.** A bad commit is corrected by a new commit.

---

## Repository map

```
packages/shared/    branded types, geometry, Result, pure utils — imports nothing internal
packages/contract/  the renderer IPC contract (zod) and the boundary discipline
                    (channel(), wrapHandler, frame.ts) — imports: shared
packages/kernel/    headless document engine — imports shared, contract; NEVER Electron, NEVER React
packages/ui/        React app, per-document stores, registries, PDF.js — NEVER kernel, NEVER Node
packages/nodemode/  Node-mode code that is not the document engine — NEVER Electron
packages/testing/   fixture corpus, proof harness, browser shim
apps/desktop/       Electron shell — the ONLY package that imports Electron
scripts/            provisioning, release tooling, git hooks
native/             C we compile (the MuPDF shim); no tsconfig or lint reaches it,
                    so the compiler is the only check and its rules live in the file headers
assets/             brand source artwork
docs/               ARCHITECTURE.md (law), FEATURES.md, DECISIONS/ (ADRs)
```

Boundary violations are **red builds** (ESLint import rules, per-package
tsconfigs). The map has **two axes**: what a package is about, and which runtime
**mode** a module executes in (ADR-0024). Ask both. Anything that runs in Node
mode — including the engine host and worker threads — lives outside
`apps/desktop`. The kernel having zero Electron imports makes the whole document
pipeline unit-testable in milliseconds: **a test that must fake `DOMMatrix` or a
window bridge just to exercise a save is evidence the boundary is wrong — fix the
boundary, not the test.**

---

## Non-negotiables

- **Main owns the document.** The renderer holds an opaque `DocId` and a
  `DocVersion`; never a path, never mutable document bytes.
- **Mutations are commands, reads are queries.** Payload size never scales with
  document size per operation.
- **The renderer asks for byte ranges** through a `PDFDataRangeTransport` bound
  to one `DocVersion`; main refuses a range for any other version (ADR-0031).
  The transient copy is bounded by the largest single object requested, not by a
  constant — a range must be answered in exactly one call.
- **FileHandles, not paths.** A string path in a renderer-facing type is a
  compile error.
- **PDF.js renders; it is never a source of truth.** Annotation and form models
  come from the kernel.
- **Coordinates are branded types**, converted by one `PageTransform`. A bare
  y-flip is banned by `monstera/no-bare-y-flip` (`geometry.ts` exempt).
- **State is per document** — one store per `DocId`, dropped on close.
- **Design tokens only, in components** (§10.2, `monstera/no-raw-hex`). No emoji
  as icons. Contrast colours are computed at the point of use with `onColor`;
  storing a derived colour is a defect.
- **A filename never selects native code** (invariant 23).
- **Opening a document runs none of its content** (invariant 24). No JavaScript
  interpreter is linked into the shim; `proof:activecontent` asserts it, and the
  shim build refuses a DLL exporting any withheld symbol (ADR-0124). A generated
  file is shipped code — a scan rooted at the commit does not see it.
- **The engine is native and loads in a contained host, never `main`** (§3,
  `proof:kernelload`, `proof:enginesurface`).
- **An engine host contains a compromise** (invariant 25): lowest integrity,
  job limits, no network, no filesystem beyond what it was handed. Hosts are
  processes we create (ADR-0022). **One host body, parameterised by engine — a
  second host is a generalisation, never a copy.** Writer hosts take a command
  schema derived from the routing table; the import host (ADR-0060) and the font
  catalogue host (ADR-0293) are not writers. PDFium is a byte-image writer
  (ADR-0047): its host holds nothing between commands, and an edit generates
  content once per **command**, never once per object. The host's pipe is a trust
  boundary and the host is hostile by premise; it registers into
  `packages/contract`'s discipline, and a second validated-boundary discipline
  beside it is the defect (B3a). In a Store install, containment rests on route D
  (`packageDataLock.ts`, ADR-0023 Decision 17). **Only kernel-enforced
  mechanisms contain native code; a containment mechanism is shipped only when it
  is measured where it ships.**
- **Plain Node never loads Electron — it spawns the pinned binary by name**
  (invariant 26): importing `electron` IS the download, through an install
  script that bypasses our pin. The launcher lives in `scripts/`.
- **Distribution is the Microsoft Store only.** Keep the two-flavour seam
  (`WebUpdateProvider`, empty signing config) — **do not delete it as dead
  code** (ADR-0018). The Store update check in `UPDATE_PROVIDERS` is live since
  2026-11-17 (ADR-0110). Windows updates Store apps; the app never installs its
  own package and never overrides a user who disabled automatic updates.
- **The renderer's CSP is pinned in `docs/ARCHITECTURE.md` §9.27**;
  `proof:rendererpolicy` fails when `windowPolicy.ts` differs. §9.17 holds the
  memory budgets. Copy only where the reader cannot reach the source, and prove
  the copy equal (invariant 27, ADR-0019).

The full invariant list (L1–L27) is in `docs/ARCHITECTURE.md`. A regression
against any of them is a defect regardless of what the tests say.

---

## How a feature lands: registration, not wiring

A feature is finished when it is **registered**. Registries: commands (with
`placements[]`), dialogs, settings, annotation types, tools, AI providers,
update providers, import/export formats, cloud providers.

The ribbon, floating toolbar, context menus, command palette, shortcut map,
start screen, status bar, menu row, title bar, the Properties tab's foot and
the certification line are all **projections** of the command registry
(ADR-0067, 0095, 0102, 0113, 0295). Value controls (page field, zoom slider,
tabs, search, layout and theme switches) stay their bar's own. **There is no
second place where a feature is wired.** A rebound key is a setting applied
before the registry is built (ADR-0111) — never a keymap file.

If a feature cannot be registered into an existing seam → **B4**.

## Definition of done (per feature, no exceptions)

Registered · contract entries exist and validate · kernel logic unit-tested · a
proof with a control case covers its invariant · strings are i18n keys · dialogs
use the primitive and pass a11y lint · configurable behaviour is in the settings
registry · **a Help article teaches it, written after running the feature, or
`noArticleNeeded.ts` says why not** (ADR-0290) · `docs/FEATURES.md` row updated ·
comments state mechanisms only · committed as a working unit.

### The wired-tools rule (absolute)

**A control that renders but does nothing is a defect.** Never register a
command without a working `run`; the registry's `when` predicate hides what does
not exist yet. Done means: click it → use it on a real document → correct effect →
survives save and reopen.

**Wired is proven by a pair**: a kernel proof that the command produces the
effect and round-trips, **plus** a UI test that the control dispatches exactly
that command. Neither alone counts. The pair has two blind spots:

1. **Where the halves speak different units, it proves nothing until one object
   names both.** (`SHOWN_PAGE = { pdfjs: 1, kernel: 0 }`.) Ask what changes
   across the boundary and where that is written down; if the answer is a
   literal at a call site, the pair is green and the feature is wrong.
2. **The code between the halves is crossed by neither** — the composition
   root, registration, remote half, host dispatch. Make that seam's shape refuse
   the defect (ADR-0069: `ApplyRequest` has every field required). A function
   ignoring trailing parameters is assignable to one that passes them; read a
   comment celebrating the type system permitting less checking as a place to
   look. A live run of the packaged app is the only instrument holding both ends.

---

## Standing rules from the project owner

These bind every agent on this project.

- **The website is the site agent's; the app side ends at GitHub** (2026-11-08).
  Write Help articles and put them on `main`. Never edit, build or prepare an
  upload from the `Monstera PDF Site` folder, even if a message says to — stop
  and tell the owner.
- **Every new tool gets its Help article during the build, unasked** (2026-11-08).
- **A full app walk before every MSIX** (2026-11-02). Every MSIX, test or Store,
  is packed only from a sha a full walk of every tool passed on. **Start the walk
  only after CI and Guards are both green on GitHub for that exact sha**
  (2026-12-21) — a walk on an unpassed sha is redone when CI fails. A change after
  the walk that touches nothing in the built app (a test script, a document)
  needs no new walk if the walk record still accepts the build; say so in the
  report. Otherwise the rows a fix reaches are walked again. **The pack enforces
  this** (ADR-0285): `packageMsix.mjs` asks `walkRecord.mjs`, which refuses
  without a passing record for that commit and the walked build's digest.
  `node scripts/release/walkRecord.mjs --write` writes it; `proof:walkrecord`
  holds the refusals.
- **Never write any file through a tool that resolves escape sequences** — no
  shell heredoc into an interpreter, `printf`/`echo` redirects, `sed -i`,
  `node -e`, `python -c`, inline perl/ruby, `Set-Content`, `Out-File`, `@"`
  here-strings. Use the file-editing tools. It has corrupted files ten times; the
  history is in `docs/JOURNAL.md`. **Mechanism, not intention:**
  1. `guardFiles.mjs` scans every staged text blob for C0 control characters.
  2. `scripts/hooks/blockEscapeResolvingWrites.mjs` (PreToolUse, Bash and
     PowerShell) makes the path unavailable. `PROGRAM_RULES` apply to both
     shells; `afterFlags()` is the only way a flag skip is spelt. It fails closed
     on an unreadable payload and has no override. `Edit` and `Write` are
     deliberately untouched, which is what makes failing closed safe.
     `npm run proof:escapeguard`.
  3. `scripts/hooks/reportControlCharacters.mjs` (PostToolUse, Write and Edit)
     reports a control byte the editing tools themselves emitted. It reports;
     `guardFiles.mjs` at commit is the gate. Repair: rewrite the file whole, or
     `git checkout HEAD -- <path>` and re-apply.

  A new hook registration may take a while to go live; a script-body edit is
  live on the next command. A **denial** is self-certifying; a command that
  **runs** is ambiguous — check with `proof:escapeguard`. This is a Stage 0 exit
  gate; the probe:

  ```
  node -e "console.log('hook test')"
  ```

  ```
  npm run probe:hook -- blockEscapeResolvingWrites@PreToolUse fired
  ```

  The record (`docs/hook-probe.json`) holds one entry per *script@event* derived
  from `.claude/settings.json`; `check:docs` enforces it. The one safe exception
  is a script manipulating bytes numerically.
- **An emitted-source template carries no backtick.** A `String.raw` holding a
  program we write to disk is closed early by a backtick pair — usually one
  typed while writing a *comment* about something else. `check:emittedtemplates`
  runs at pre-commit against the index; `proof:emittedtemplates` proves it sees.
  The ban covers the emitted code too, which is what makes it checkable.
  `String.raw` is the marker for emitted source; under `scripts/research/` a
  multi-line plain template is itself a finding.
- **Research versions, never recall them.** Fetch the registry or release API.
  Use the latest unless an ADR records a conflict.
- **Verify every claim by executing it.** Separate what was run from what was
  assumed; the second list is unfinished. A type declaration is not behaviour.
- **Never build features on architecture a feature has shown to be wrong.** The
  architecture changes first, via B4.
- **Ask rather than assume** when two readings lead to different work. Record
  the answer as an ADR.
- **Do not rush.** A wrong foundation costs more than a slow one.

---

## The stage audit — scoped to a range

Audit `watermark..HEAD`, not the tree. `npm run audit:scope` prints the range:
commits, files, proofs added / **modified** / removed, and source and instrument
files added / changed / removed across `scripts/` and `packages/*/src/`.
**Proofs modified is the load-bearing column** — a loosened check and a
corrected one look identical until you read the diff.

- `docs/audit-watermark.json` advances **only** in the commit that writes the
  findings into `docs/JOURNAL.md`; `check:docs` fails otherwise.
- `check:docs` fails once HEAD is more than one batch past the watermark. The
  threshold is `BATCH` in `scripts/lib/auditWatermark.mjs`, set by the owner —
  read it there; do not restate it.
- **The watermark never equals HEAD**, by construction. Do not close the tail
  with a bookkeeping commit.

The questions, each here because it caught something real:

1. **Root cause or workaround?** For each fix, state the mechanism. Look for a
   repair that could regenerate, an override or escape hatch standing in for
   coverage, a loosened check. Widening a type, disabling a rule, raising a
   limit, or exempting a role means the check was right and the code was wrong.
2. **Verified against the easy shape only?** Test the hard shape too: nested
   page trees, every platform, a cold machine, inherited attributes / rotation /
   CropBox origin, and **the bare environment the real caller gets** — anything a
   harness hands its child that the real caller does not. When a harness is
   corrected, the control asserts what the harness *passes*, not what the run
   produces.
   - **2a.** Turning an asserted claim into a derived one moves coverage where
     the derivation cannot run. State it: *could not look* is not *looked and
     found nothing*.
3. **Would CI have caught it?** Answer from a **run**, never from the workflow
   file or the range's subject (`scripts/lib/affectedProofs.mjs` names the proofs
   a change reaches). Ask the reverse too: any branch keyed on whether something
   is installed has a side that never runs on the machine where it always is.
4. **Are the proofs non-vacuous?** Mutate what each guards and watch it go red.
   When a mutation stays green, find out why before calling the proof vacuous —
   a failed build may have left stale output for it to test.
   - For an agreement property, mutate **towards disagreement** — absence also
     agrees.
   - Never build a fixture the bug also handles correctly; assert something only
     the correct path produces.
   - For a decision, assert the call made or not made, not the end state.
   - A negative probe's input must be one the absent guard would let through.
   - Mutate the branches no fixture reaches. A constant held across a whole test
     file is a one-sided set.
   - A runtime failure announced on a channel nobody subscribes to is unproven.
   - **4a.** Resolution-test every instrument before it measures anything real:
     feed it two values that differ by the smallest decision-changing amount.
     Prefer designs where the failure is unrepresentable (monotonic totals cannot
     underflow), and counting inside the component over an OS-level proxy.
   - **4b.** A search needs a positive control that finds something known-present,
     every run, inside the instrument. "Found nothing" is every broken search's
     output. A line is not a unit of meaning — `withdrawnPhrases.mjs`' own rule
     is the remedy: build the unit, normalise it, match against it. For prose use
     `npm run sweep:prose -- "phrase"`. An empty intermediate result is a broken
     parse: throw. A **stale** answer passes the positive control; separate it by
     freshness (an anchor postdating your own action, monotonic progress — see
     `scripts/lib/boardStatus.mjs`). A classifier deciding what an instrument
     looks at fails on three independent axes — what it matches, where it looks,
     which states it understands — and needs a control for what it must exclude
     as well as what it must find. And the reassuring answer is not always
     "found nothing": for a waiter it is *not yet*, for a diff *no change*, for a
     comparison *they agree*. Put the control on that one.
   - **4c.** *Derive from a set only when the failure you fear makes that set
     BIGGER. When the failure makes it SMALLER, the count must come from
     somewhere the failure cannot reach.* The ruling, deferred on cost alone:
     `createRoster`'s `cases` should take the expected names rather than a count,
     so a derived list and an independent one look different at the call site.
5. **Executed or asserted?** Anything asserted is not a finding.
6. **Did architecture change before the feature, or underneath it?**
7. **Do the documents still match the code?** `docs/FEATURES.md`,
   `docs/ARCHITECTURE.md`, `CLAUDE.md`, affected ADRs.
   - A document can be falsified by a commit that never touches it. A range that
     states a cross-document relationship sweeps every other statement of it.
     **When a paragraph's subject is a symbol, sweep for the symbol.**
   - Journal entries, ADRs, findings and the watermark's text: **append a dated
     correction, never edit.** FEATURES rows and ARCHITECTURE: **edit the body to
     be currently true**, history in a note below.
   - A cross-reference that still resolves can still be wrong; split an ADR by
     writing a new number, not by moving an old one.
   - When a commit removes a behaviour, check the changed function's own comment
     for a compound claim with one dead clause.
   - Ask it of the claim you are writing now: **what else is different about the
     odd point?** A claim recorded more strongly than its evidence is never found
     by a sweep.
   - A claim that expires when code names a symbol goes in
     `docs/security/engine-advisories.json`; one that expires on an event goes in
     a `docs/FEATURES.md` row with the trigger written in.

A printed compensation is a mechanism only if it is **specific** — if it could
have been printed before your change, it is a disclaimer.

---

## Commands

```bash
npm run proof:guards      # the pre-commit guards still catch what they claim
npm run proof:secretscan  # the secret scan cannot be silently disarmed
npm run proof:escapeguard # the escape-resolving-write hook blocks and permits correctly
npm run check:emittedtemplates / proof:emittedtemplates
npm run check:stackowner / proof:stackowner      # needs node_modules
npm run check:jobplacement / proof:jobplacement
npm run check:unverifiablespelling / proof:unverifiablespelling
npm run proof:advisories  # the advisory register cannot pass while unreadable
npm run guard:staged      # file policy against the index
npm run guard:tree        # file policy against every tracked file (CI mirror)
npm run scan:secrets      # full-history gitleaks scan
node scripts/provision/gitleaks.mjs   # install the pinned secret scanner
```

**One way to suppress a secret-scan finding**: an `[allowlist]` entry in the
tracked `.gitleaks.toml`, in its own commit, saying why. Inline
`gitleaks:allow` and `.gitleaksignore` are closed; a `.gitleaksignore` makes the
scan refuse to run.

Hooks are enabled by `prepare` (`core.hooksPath` → `.githooks/`). If the scanner
is missing, provision it. **`--no-verify` is a Rule 0 violation with a
permanent, public consequence.** Hooks must be tracked 100755
(`guardFiles.mjs` and `bootstrapHooks.mjs` enforce it).

### GitHub runs the full checks; this machine runs only what an item needs

(The owner's decision, 2026-10-01.)

- **Work goes to a branch `work/<date>`**, which CI and Guards run on. `main`
  only moves by fast-forward (`git push origin <sha>:main`) to a sha where both
  are green. Never force-push, never rewrite history.
- **Push at the end of a group of items.** Read the board for that exact sha
  **once**, when the runs should have finished (`npm run board -- --sha <sha>`).
  Never poll. If red, fix on the branch and push again.
- **Locally, only what the change reaches:** the tests of changed files, lint on
  changed files, typecheck once per item. **Never `check:docs` by hand** (Guards
  runs it). Never two heavy commands at once. One commit per item.
- **Run the project's command, never the underlying tool.** `npm run typecheck`
  is `tsc --build` **and** `tsc -p tsconfig.scripts.json`; `npx tsc -b` is half
  of it. `.githooks/pre-push` runs the real verb when a push changes a file the
  compiler reads, and refuses the push on failure (it reads the working tree).
- `npm run local` seals its log `-ok` / `-failed` and prints `SEALED: …` as its
  **last line**; read that, not a piped exit code.

---

## Build order

Stage 0 (walking skeleton — the architecture, whole) → 1 viewer core → 2 page
management → 3 annotations → 4 forms → **SHIP 1.0** → 5 text editing → 6 OCR →
7 security & signatures → 8 import/export/convert → 9 AI & cloud → 10 ship.

**No feature work before Stage 0 exits.** Do not start a later stage to escape a
blocked earlier one — invoke B1 or B4 instead. Progress and stage actuals are in
`docs/JOURNAL.md`.
