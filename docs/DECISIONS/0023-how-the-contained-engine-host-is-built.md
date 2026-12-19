# ADR-0023 — How the contained engine host is built

- **Status:** Accepted
- **Date:** 2026-08-22
- **Follows:** [ADR-0022](0022-the-engine-host-is-a-process-we-create.md), which
  decided *what* the host is. This decides *how* it is built.
- **Constrains:** `docs/ARCHITECTURE.md` §9.17 (the budget it must read), §9.25
  (the properties it must obtain), §5 (the discipline its protocol takes).

## Context

ADR-0022 settled that the engine hosts are processes this application creates,
because two of invariant 25's four properties are supplied by an AppContainer and
`utilityProcess.fork` cannot create one. That decision leaves a set of mechanism
questions which were raised against the research and deliberately not answered
inside an instrument that asserts nothing.

This ADR answers them before any host code exists, because each is a question
whose wrong answer is invisible once there is something working built on top.

## Decision

### 1. Owning the creation route makes three windows unrepresentable, not handled

This is the first thing to state, because it changes two of the questions below
from *how do we handle this* into *this cannot occur*.

`utilityProcess.fork` returns a process that is **already running**. Everything
applied afterwards — the job object, the integrity level — is applied to a
process that has executed. Three windows follow, and the research carried a
handshake design for one of them (finding PP-6).

`CreateProcessW` takes `CREATE_SUSPENDED`, and the AppContainer is applied *at
creation* by the token itself.

| window | with `utilityProcess.fork` | with our route |
|---|---|---|
| created → job assigned | real; needs a handshake so the host runs nothing first | **closed by construction** — assign the job, then `ResumeThread` |
| created → integrity lowered | real; the host had to RUN in order to lower itself, so (a) was not in force at instruction one | **there is no window** — the LowBox token is Low at creation |
| contained → first document byte | needs the host to refuse work until told | still real, and it is the only one left |

So: **the host is created suspended, the job is assigned, and only then is the
thread resumed.** PP-6's handshake is withdrawn as unnecessary for the first two
windows — a handshake is a runtime agreement two parties can get wrong, and B5
prefers the shape that cannot express the bug.

**EXECUTED, not reasoned** (`lowboxSpike.mjs`, ORDERING section), because this
withdraws a designed mechanism and a decision to remove a guard should not stand
on an inference:

```
route   {"assigned":true,"inJobBeforeResume":true,"integrityBeforeResume":"0x2000","previousSuspendCount":1}
lowbox  {"assigned":true,"inJobBeforeResume":true,"integrityBeforeResume":"0x1000","previousSuspendCount":1}

baseline (no job from us)  allowed   spawned before doing anything else
route    (job, suspended)  refused   spawnSync ... UNKNOWN
```

Three readings, each carrying its own weight. `previousSuspendCount: 1` is what
`ResumeThread` returns as the count *before* the call, so it separates *we asked
for `CREATE_SUSPENDED`* from *it took effect* — a running thread reports 0.
`inJobBeforeResume: true` is the assignment landing while the process is still
suspended. And **the host's very first action is a spawn attempt**, so its
refusal is evidence the job was in force at instruction one rather than at some
point afterwards; the baseline, forked by Electron with no job of ours, spawns —
which is what separates the ordering from the container, since a LowBox refuses
process creation for its own reasons too.

**The second window gets the same treatment, and the honest question sharpened
it.** Calling it "structural" was about to be a weaker claim than it needed to
be: **the second window is integrity, and integrity is property (a) — so if the
host has to run in order to lower itself, (a) is not in force at instruction
one.** A window with no stated permissible action is one somebody later puts work
into, so it needed either a reading or a rule.

It got a reading, and there is no window: `integrityBeforeResume` is read by main
against the child's token **while the process is still suspended**, and the
container's token is already **Low**.

| cell | integrity before the first instruction |
|---|---|
| `route` — our route, no container | `0x2000` (Medium) |
| `lowbox` — our route, container | **`0x1000` (Low)** |

Two readings differing across the one variable, which is the same shape that
made the utility-process integrity measurement a reading rather than a hope.

**So the host never lowers itself, and that removes a mechanism rather than
scheduling one.** `hostFixture.mjs` had the host call `SetTokenInformation` on
its own token because a utility process has no other route — and finding PP-2 is
the consequence: afterwards it cannot open its own token at all, so the
verification had to come from main. None of that exists here. (a) arrives with
the process, it is read from outside, and there is no interval to write rules
about.

The third window survives and keeps its handshake: the host accepts no document
byte until main has confirmed the host is contained, because "the container was
applied" and "main has verified it" are different facts and only the second is
evidence.

### 2. The job's memory limit is derived from §9.17, undefaulted (finding PP-4)

The research fixture carries `ProcessMemoryLimit: 512 * 1024 * 1024` — a literal
in a Windows struct, which is where a number survives review most easily. In
shipped code that is a **second opinion about §9.17's `mupdf-host` budget**, and
ADR-0012 already decided that the invariant holds the pen and code reads it.

So the limit is parsed from `memoryBudgets.mjs`, which parses §9.17's machine-read
line, and it takes the **absolute cap** rather than the multiple — §9.17 says the
absolute cap "bounds the whole process, because the machine pays for the baseline
too, and containment is about what the machine has to survive", which is exactly
what a job's `ProcessMemoryLimit` is.

**Undefaulted.** No `?? someNumber`, no fallback. A budget that cannot be read is
a host that does not start, for the same reason the composition root recomputes
its ceiling and fails when the constant differs: a default is how a withdrawn
number returns.

### 3. The job limit is the BACKSTOP. Main monitoring and killing is the mechanism (finding PP-5)

§9.17 says a `mupdf-host` breach means **kill-and-restart, never a raised
number**, and §2 says that is the same recovery route as handle recycling and
failed-save recovery — one route, reached three ways.

A job `ProcessMemoryLimit` does not do that. It makes the *allocation fail inside
the host*, which hands MuPDF an out-of-memory condition in native code — a
different event with a different failure shape, and not the one ADR-0007
designed. **"We set a job memory limit" reads as satisfying that design and does
not.**

Both exist, and the ADR states which is which:

- **Primary:** main samples the host's memory and kills it at the budget,
  restarting from canonical bytes plus the command log. This is the designed
  behaviour and the one the recovery path is written against.
- **Backstop:** the job limit, set higher than nothing and lower than the machine
  dying, catching the case where the host allocates faster than main samples.
  It exists because a sampler is not a guarantee.

A breach of the backstop is a **defect in the primary**, not a normal event, and
must be reported as one rather than absorbed.

### 4. The host protocol: framing beneath the contract, never beside it

ADR-0022 decided the discipline. The mechanism:

- The transport is a **named pipe created by main with the container SID in its
  DACL.** Node's `net.createServer` sets no DACL for the container — measured,
  `EPERM` from the contained host beside a connection from the uncontained one —
  so the pipe is created through Win32 with an explicit security descriptor and
  handed to Node, not created by Node.
- The framing is **length-prefixed**, fixed-width, with a declared maximum. It is
  parsed before any schema is consulted, which makes it the first thing a hostile
  peer reaches: a length field that can be trusted to size an allocation is the
  classic way this goes wrong, so the maximum is checked before the allocation
  and a frame that exceeds it kills the host rather than truncating.
- Above the frame, `packages/contract`'s existing discipline: one definition per
  channel, zod for params and result, validation in one generated boundary
  wrapper. **`defineWorkerContract` is extended to carry a byte-stream transport
  rather than copied** — if it turns out it cannot be, the finding is that we
  have two opinions about wire validation and the answer is to fix the helper,
  not to write a second one (B3a).
- Errors cross structurally, as §5 already requires.

### 5. The container's lifecycle, and the premise the shipped design rests on

- The profile is created if absent at first host creation, named from the
  application's own identity, and **never deleted** — deleting it would silently
  drop every ACE that names it.

#### THE NO-RUNTIME-GRANT BRANCH IS PRIMARY, and it is a premise with an expiry

**Premise P1:** *under the shipped install root, the runtime, the FFI and the
engine shim are reachable by an AppContainer without any grant this application
makes — because MSIX-installed files inherit read+execute for `ALL APPLICATION
PACKAGES`, and every AppContainer is a member of it.*

**Why this is primary rather than the five grants.** MSIX-installed files under
`C:\Program Files\WindowsApps\<package>` are **read-only to the app itself** — a
packaged application cannot modify ACLs on its own installed files — and
distribution is Store-only (ADR-0018). So a design that *needs* a runtime grant
on an install-root path cannot execute on a real install at all. It would not
degrade; it would fail on every machine.

That reframes what the spike measured. **The five grants are a development
accommodation, not the shipped mechanism.** A checkout under
`C:\Users\…\Desktop` grants application packages nothing, so the spike had to
supply by hand what the install root is expected to supply by inheritance. The
only ACL the shipped app sets at runtime is on a path **it creates** — the handed
directory — which it fully controls, and which is not an install-root path.

Saying this now rather than later changes which path carries the tests, which is
the whole reason it belongs in the decision and not in a follow-up.

#### P1 is not measured, and the failure mode is named rather than discovered

`icacls "C:\Program Files\WindowsApps"` returns **Access is denied** without
elevation, so this seat cannot read it. That is a *could-not-look*, not a
*looked-and-found-nothing*, and the two must not share an output.

Nor is it settled by building a package to find out: **installers are built only
when the owner asks** (B8), and that is the owner's call.

**The expiry.** P1 is carried as a named premise, and it expires the first time
any of these happens: the app is packaged for the Store; an elevated read of the
install root becomes available; or Stage 7 begins, whichever is first. **It is
not "owed before Stage 10"** — if P1 is false it does not add work to this ADR,
it **invalidates the mechanism**, and a premise that can invalidate a decision has
to be checked while the decision is still cheap to change.

**What the probe reports when P1 is false**, so the failure names its cause
instead of being mute. The host factory verifies the container's reach at startup
and fails closed — one positive probe (a path the host must reach) and one
negative probe (a path it must not, built from one the *uncontained* cell reads
successfully, so refusal and impossibility cannot share an observation). Failing
closed is right. **Failing closed on a condition the app has no power to fix is
not a guard, it is a guaranteed outage with a good diagnostic** — so the
diagnostic has to distinguish the two:

| what the probe sees | what it means | what it says |
|---|---|---|
| positive probe refused, on an **install-root** path | **P1 is false.** The app cannot fix this by granting, because it cannot write its own ACLs | names P1, names the path, and says the containment branch is unavailable on this installation — a branch-level failure, reported as such and not as a document error |
| positive probe refused, on a path the app **created** | a grant this app is responsible for did not take | names the path and the grant, because this one *is* actionable |
| negative probe **allowed** | the container is not containing | the loudest case: containment is absent while the host appears healthy |

The first row is the one this section exists for. **A product that cannot open a
document is not an acceptable outcome of a security mechanism**, so if P1 comes
back false the answer is a decision to retake — the utility-process host with (a)
and (b), or a different route to the install root — and not a retry loop or a
silently disabled container. Recorded here so that whoever meets it knows it is a
premise failing and not a bug.

### 6. The research→proof transition (finding RR-3)

`scripts/research/` asserts nothing and gates nothing, on purpose. What becomes a
proof, and where:

- **Which assertions.** The four properties, each as a differential against a
  cell that removes only its own mechanism — never as a single "everything
  applied and everything refused" run, which cannot say which mechanism produced
  which denial.
- **The route control comes with them.** A property verdict read from a
  comparison that crosses two variables is not a verdict, so the proof carries
  the middle cell and refuses to report properties when it fails.
- **Where it runs:** the shim job. It is `windows-latest`, it builds MuPDF, and
  it now provisions Electron (finding RR-1) — the only job that can host one.
  **That step's consumer is this proof**, which discharges finding TT-1: if this
  ADR had concluded the fixture stays research-only, the provisioning step would
  have been removed in the same commit.
- **Where provisioning is impossible**, the result is `UNVERIFIABLE` and never
  `passed`. A proof that cannot look must not print the reassuring answer, which
  is the advisory register's rule and applies with more force here, because
  "containment asserted" is the most reassuring line in the build.
- **The instrument's own controls travel with it**: the ACL absence check keeps
  its post-grant positive control, and the attribution table keeps `unreadable`
  as a terminal, non-zero state.

## Rejected alternatives

**A handshake for the job-assignment window.** Correct for `utilityProcess.fork`
and unnecessary here: `CREATE_SUSPENDED` closes the window by construction, and a
runtime agreement is a thing two parties can get wrong.

**The job memory limit as the containment mechanism, with no sampler.** Rejected:
it produces a native out-of-memory inside MuPDF, not the kill-and-restart §9.17
specifies, and it would quietly replace a designed recovery path with an
undesigned failure.

**A default for the memory limit when §9.17 cannot be parsed.** Rejected: a
default is how a withdrawn number returns, and a host that will not start is a
louder failure than a host contained to a number nobody chose.

**Creating the pipe with Node and adjusting its DACL afterwards.** Rejected: the
window between creation and adjustment is exactly the shape §1 above spends
effort closing everywhere else, and it would be the only one left open for no
reason but convenience.

**Assuming the Store install root grants `ALL APPLICATION PACKAGES`, silently.**
The inheritance is the *primary branch* (P1), but assuming it without a startup
check would convert a premise failure into a silent loss of containment. It is
carried as a named premise with an expiry and verified at runtime instead.

**Making the five measured grants the shipped mechanism.** Rejected on the
constraint rather than on preference: MSIX-installed files are read-only to the
app itself, so a design that needs a runtime grant on an install-root path
cannot execute on any real installation. It would fail on every machine, not
some — which is why the branch had to be chosen now rather than discovered at
packaging.

## Note, 2026-08-22 — where P1's expiry is carried

§5 states P1's three expiry conditions and does not say what watches them.
It is carried on **`docs/FEATURES.md`'s packaging-skeleton row**, which already
owns *"an MSIX application cannot write to its install directory"* — the
constraint P1 is the other half of.

Deliberately **not** in `docs/security/engine-advisories.json`. That register's
mechanism is a symbol scan — *"the day shipped code names X"* — and P1's three
conditions are all **events**. A claim whose expiry no scan can see becomes a
verdict that never fires, sitting green and reading as coverage, which is the
state `engine-host-containment` was in until it was re-pointed on the same day.

## Correction, 2026-08-22 — `defineWorkerContract` does not exist (finding XX-1)

§4 above instructs that *"`defineWorkerContract` is extended to carry a
byte-stream transport rather than copied"*. **No such helper is implemented.**
`BUILD-PROMPT.md` Part D and `docs/ARCHITECTURE.md` §5 described it in the
present tense, ADR-0022 §4 repeated it, and this ADR turned it into an
instruction — three documents deep, none of which looked.

The instruction's *intent* is unchanged and is what to follow: extend the one
validated-boundary discipline, never write a second (B3a). Today that discipline
is `channel()` plus `wrapHandler`/`wrapHandlers`/`createClient`, and
`packages/contract/src/frame.ts` is the byte-stream layer beneath it, added in
`9429e00`. Whoever writes the worker protocol either extends those or builds the
named helper on top of them.

Left as written, because what this ADR instructed at the time is the record.
`docs/ARCHITECTURE.md` §5's **body** is corrected instead, being living law.

## Decision 7 — what crosses the pipe: intent and handles, never images (decided 2026-08-22)

*Numbered into the same sequence as §1–§6, which are `###` under `## Decision`.
This one and §8 were decided later and are appended at `##`, beside the
corrections, because this document is a record and appended sections are not
reordered into the body above them. The heading says "Decision" so the level
carries the same meaning either way.*

§4 settled the *shape* of the protocol and left its *payload* open, which is the
question that decides the frame maximum. Appended rather than folded into §4,
because this ADR's earlier text is a record of what was decided when.

**Intent and handles cross. Document images do not. The frame maximum is
kilobytes.**

### It follows from a budget this repository already enforces

Main's memory budget is **≤ 1.5× file size**, machine-read from
`docs/ARCHITECTURE.md` §9.17 and enforced on every push. Main already holds the
canonical image, measured at **1.00×**. Serialising a second full copy into a
pipe write puts main at **2.00×** — which is precisely the figure `perf:gate`
reports for two resident images, and it FAILS on both content shapes.

**A design whose normal path breaches a budget this repository enforces is wrong
before anyone argues about it.** No new measurement was needed and none was
taken; the numbers were already on the board.

### Three things support it, and none of them is the reason

Recorded separately from the argument above, because a supporting consideration
promoted to a reason is how a decision survives the withdrawal of its actual
basis.

1. **Invariant 25(d) presupposes handed paths.** *"Reaches no filesystem path it
   was not handed"* is a statement about a host that is handed some. A host that
   received everything over a pipe would have the simpler property, and that is
   not what the law says.
2. **The handed directory already exists in the design.** The LowBox spike
   measured a grant of **modify** on what the host was handed, because a host
   that reports has to write where it was handed.
3. **ADR-0007's kill-and-restart re-reads a path.** Re-transmitting hundreds of
   megabytes from a main process already near its ceiling is the worst possible
   moment to do the most expensive thing.

### How an image actually reaches the host is mechanism, and wants a measurement

Not decided here, and deliberately not chosen from an armchair. **The candidate
to test first:** main writes its canonical image to a handed path once per
version, and the host reads it there.

Its argument is not performance. It keeps **main the single source of truth** —
the host never opens the user's original, so the two cannot disagree about a
file that changed underneath, which is the entire subject of ADR-0009's identity
work.

**Split the grants by verb: read on the snapshot, modify only on the output
directory.** A compromised host that can rewrite the user's document is a
materially worse outcome than one that can read a copy of it, and the spike's
single modify grant on "what it was handed" does not distinguish the two.

### One argument to expect, and to refuse on its merits

Three of the four writers of record — `@cantoo/pdf-lib` field creation,
`@signpdf` — consume and produce whole byte images (`engineSeam.ts`), and
someone will conclude that this forces images through the pipe.

**It does not.** Whether those JavaScript writers run in the engine host *at all*
is undecided, and invariant 25's argument is about **native** memory-safety bugs.
A byte-image writer running in main needs no pipe crossing whatever.

**Do not let that widen the frame maximum without its own decision.** The
maximum is a required, undefaulted argument precisely so that widening it is a
visible act at a named call site rather than a constant somebody edits.

## Correction, 2026-08-22 — `hostFixture.mjs` no longer exists (finding WW-1)

§1 above names `hostFixture.mjs` as the instrument that had the host call
`SetTokenInformation` on its own token, and that remains an accurate statement
about what that file did. **The file has been deleted**, so it is history rather
than somewhere to go and look.

The reason is this ADR's own §1. Deciding that the LowBox token is Low at
creation withdrew the mechanism the fixture's variant matrix was switching, on a
process type ADR-0022 had already withdrawn — so the instrument named *one
realistic engine host* was the one that had stopped being realistic, and two
instruments measuring two process types breaks RR-2's premise that every
containment conclusion comes from one.

It was **consolidated rather than repaired**: the per-property variant matrix,
the four-state outcome classifier and the removed-contained-reading control moved
into `scripts/research/lowboxSpike.mjs`, which creates the process the shipped
way. That file is now the only containment instrument, and it is the one §6
(RR-3) turns into a proof. One reading did not survive the move and is printed
where it would have been: **(b) memory**, because the fixture measured it against
a 512 MB literal and §2 of this ADR makes the shipped limit a derivation — so the
measurement belongs with the derivation, at RR-3.

Left as written above, because what this ADR said at the time is the record.

## Re-verification, 2026-08-22 — §1's reading, taken again on a fully lit instrument (EEE-1)

§1 withdrew finding PP-6's handshake on one measurement: the LowBox token is
**Low at creation**, read by main while the process is still suspended. BBB-1
then established that both contained cells of `scripts/research/lowboxSpike.mjs`
had been **dark from `56f77f7` onward** — the commit that introduced §1's own
ordering probe. §1's evidence was taken inside that window.

**The argument that the reading survived was sound and was not sufficient.**
`integrityBeforeResume` is read by main from the parent process, not reported by
the host, so it sits outside the blinded set — and *plausible* is the wrong
standard for a measurement that deleted a designed guard. QQ-2's discipline
applies to this project's own record: a conclusion about the host is only about
the host if it was measured on a host that was not partly dark at the time.

**Re-run on the repaired instrument, 2026-08-22.** All four `CreateProcessW`
cells completed their full probe chain — every probe reported and every report
was written, so no cell was dark — and the table printed **zero unreadable
rows**, exiting 0:

| cell | LowBox | job | `integrityBeforeResume` |
|---|---|---|---|
| `route` | no | yes | `0x2000` (Medium) |
| `route-no-job` | no | no | `0x2000` (Medium) |
| `lowbox` | **yes** | yes | **`0x1000` (Low)** |
| `lowbox-no-job` | **yes** | no | **`0x1000` (Low)** |

§1's reading reproduces, and the job axis WW-1 added strengthens it beyond a
re-run: the value is **identical in both contained cells regardless of the
job**, which is what a property of the token at creation looks like and is not
what a property of anything applied afterwards would look like. The withdrawal
of PP-6's handshake for this window stands.

**ADR-0022 was never exposed to this, and the order is worth stating so nobody
reconstructs it.** Its evidence came from `36caf21`; ADR-0022 itself is
`9741cc3`; the blinding arrived in `56f77f7`. So the decision rests on a
measurement taken **two commits before** the blinding, and the ADR was written
one commit before it.

## Correction, 2026-08-23 — the container's refusal of process creation is BUILD-DEPENDENT, and Decision 8 is stronger for it

WW-1's matrix established that invariant 25(b) is delivered by the **job** and
not by the container, measured on the developing machine: a contained host with
no job of ours spawned a process without difficulty. Decision 8 rests on that —
a host with the container applied and the assignment failed looks contained and
is not, so a failed assignment must kill the process.

**On `windows-latest` it does not spawn.** The first CI run that reached the
cells reported the contained no-job cell **refused `EPERM`**, where this machine
allows it. So the AppContainer denies process creation on that Windows build and
not on Windows 11, and WW-1's reading was true of one environment rather than of
AppContainers.

**Decision 8 does not weaken; it gets a better argument.** It rests on *the
container cannot be relied upon for (b)*, and a mechanism present on some builds
and absent on others is precisely something you cannot rely on — which is a
stronger statement than *it is absent*, because a reader cannot dismiss it by
testing one machine. Nothing about the requirement changes: read
`IsProcessInJob`, terminate on anything but `in-job`, never resume a host with
two of three.

**What changes is what the proof asserts.** That row expected `same`. It now
expects `either` and asserts the half that is invariant — the UNCONTAINED cell
must still be able to spawn, which is what makes the neighbouring row's refusal
attributable to the job. Without that half a row expecting `either` would be
satisfied by two dead cells.

Recorded as a **coverage reduction** under audit item 2a: one direction less is
asserted than before, deliberately, because asserting either direction would
assert something untrue somewhere. It is also the first fact this project has
learned about containment that its own developing machine could not have
produced.

## Note, 2026-08-23 — §6 is discharged, and the transition happened IN PLACE (finding RR-3)

§6 says `scripts/research/` asserts nothing and gates nothing, on purpose, and
describes what becomes a proof. That has now happened, and the file did not
move.

**What it asserts.** Thirteen cases: three that the uncontained host is a
working host, nine property rows each carrying the verdict the invariant
requires, and the absence control. Every cell is created by the shipped surface.
Registered as `proof:hostcontainment`, invoked by the shim job with
`--require-containment`, which turns could-not-look into a hard failure on the
one job that provisions everything — Windows, MuPDF, Electron, and now the
compiled TypeScript that puts the surface on disk. That step is what discharges
finding TT-1.

**Two of the nine expect `same`, and that is the substance rather than a
concession.** The LowBox alone does not deliver process creation — WW-1's matrix
established the job does — so asserting a difference there would assert a
containment this design does not have. The engine and the document must work
INSIDE the container, so `same` is the property and a difference means the host
cannot do its job.

**Why the path did not change.** `check:docs` requires every `scripts/` path
named in a tracked document to resolve, and this file is named by
`docs/JOURNAL.md` and by two ADRs — records, which take appended corrections and
are never edited. Moving it would have forced a choice between a red check and
editing records, to buy a tidier directory. A file's behaviour is cheap to
change and its identity is not, because identity is what records point at.

So the sentence at the top of §6 is now false of this one file, and this note is
the correction rather than an edit to it. `scripts/research/` still means *does
not gate* for everything else in it; the exception is named here and in the
file's own header, which is a live specification and says so directly.

**What §6 asked for and did not get: nothing.** The four properties are
differentials against a cell that removes only their own mechanism; the control
travels; `unreadable` stays terminal; UNVERIFIABLE is never `passed`; the ACL
absence check keeps its post-grant positive control.

## Correction, 2026-08-23 — the `baseline` cell is gone, and §1's evidence block quotes a row that no longer exists (finding RR-3)

§1's fenced reading above ends with a `baseline (no job from us)` row, and the
paragraph under it explains that the forked cell separates the ordering from the
container. **That cell has been removed from `scripts/research/lowboxSpike.mjs`.**
The block stays as written, because it is what was measured on the day; this
records what changed and re-states the reading from the cells that remain.

**Why it went.** §6 asks the proof to carry a control on the creation route. The
control it inherited was a differential against a process forked by
`utilityProcess.fork`, and **ADR-0022 decided the hosts are processes this
application creates** — so the reference is a process type nobody builds, and
agreement with it establishes nothing about ours. A differential against a
retired reference is a proxy whose referent is gone.

It was also expensive in a way that had already cost two runs. A forked cell
needs an Electron **app**, and that app started a GPU process which crash-looped
and killed whole runs before any verdict printed (finding LLL-1). The parent is
plain Node now, launched as the Electron binary under `ELECTRON_RUN_AS_NODE` by
path — the same way every cell runs.

**What replaced it, and it is not a comparison.** The uncontained `route` cell
must be observed **loading koffi, loading the shim, and opening the document it
was handed** on every run. If it cannot, the instrument prints `HOST NOT WORKING`
and offers no property verdict at all: a refusal measured against a host that
does not work is a broken run, not containment. `unreadable` remains terminal.

**§1's reading is unaffected and is now single-variable.** It never depended on
the forked row — the row was labelled *not the attribution* every time it
printed, because it changed the creation route as well. The pair that carries it
is `route` against `route-no-job`, same creation route on both sides, differing
only in the job. Measured again 2026-08-23, with the cell removed:

```
route        (our route, job)      refused   spawn UNKNOWN
route-no-job (our route, NO job)   allowed   spawned before doing anything else

route         {"assigned":true,"inJobBeforeResume":true,"previousSuspendCount":1}
route-no-job  {"assigned":"NO JOB (variant)","previousSuspendCount":1}
```

**Every property verdict in the table is byte-identical to the run taken
immediately before the removal**, which is the evidence that the fifth cell was
carrying nothing the same-route pairs did not already carry.

**The loss, stated rather than left implicit** (audit item 2a). A differential
can catch an **unanticipated** difference between two creation routes; a
working-host check catches only the three things it names. If our route broke
something that is neither koffi, nor the shim, nor opening a document — an
inherited handle, a console mode, an environment variable a future probe comes to
depend on — the forked cell would have shown it as a disagreement and this will
not. That is a genuine reduction in what the instrument can see, taken
deliberately, and the thing it cost was a reference this project no longer
builds.

## Decision 8 — a failed job assignment kills the process, never a host running with two of three (EEE-2, decided 2026-08-22)

**The measurement that forces this.** WW-1's per-property variant matrix
separated two mechanisms that had always been applied together, and the result
was not what the surrounding prose assumed:

| row | contained cell | uncontained cell | verdict |
|---|---|---|---|
| (b) process creation — job alone | `route` refused | `route-no-job` spawned | **differs** |
| (b) process creation — LowBox alone | `lowbox-no-job` spawned | `route-no-job` spawned | **same** |

**Invariant 25(b) is delivered by the job object, not by the AppContainer.** A
LowBox host with no job of ours creates child processes without difficulty.
Nothing had claimed otherwise, and nothing had separated them either — which is
the union problem the matrix exists to break.

### The state this makes representable, and it looks contained

A host created with the container applied and `AssignProcessToJobObject`
**failed** has (c) *no network* and (d) *no filesystem beyond what it was
handed*, and does **not** have (b). It is a partly contained host, and every
cheap way of asking "is this contained?" answers yes:

- the token is a LowBox token — Low at creation, per §1;
- `classifyContainment` in `packages/kernel/src/host/containment.ts` measures
  **(d)**, by probing reads. It says nothing about (b) and cannot: a host free to
  create processes still fails every filesystem probe exactly as a fully
  contained one does.

So the containment verdict and the job are **different mechanisms and neither
implies the other**, which is worth stating because the verdict's name invites
the opposite reading.

### The requirement

**If the job assignment does not take, the process is terminated. It is never
resumed.**

The ordering already in §1 makes this nearly free rather than a new mechanism:
the factory creates the process `CREATE_SUSPENDED`, assigns the job, and only
then calls `ResumeThread`. At the moment the assignment fails, the host has
executed **no instruction**. Terminating there is the natural branch; resuming
is the mistake, and it is the kind of mistake that produces a running host whose
own startup probe will confirm it is contained.

**Membership is verified, not inferred from a return value.** The factory checks
`IsProcessInJob` rather than trusting `AssignProcessToJobObject`'s boolean —
`scripts/research/lowboxSpike.mjs` already reads exactly this as
`inJobBeforeResume`, so the mechanism exists and has been exercised on every
cell of every run. A call that returned success while the process is not in the
job is the `available: true` shape at the kernel boundary.

**Two of three is not a degraded mode, it is a failure.** There is no
configuration in which a host runs with containment partially applied: invariant
25 is a conjunction, and a host that satisfies part of it is a host whose
compromise is contained in some directions and not others — which is worse than
an obvious failure, because it reports as healthy.

### Why this is written now rather than when someone meets it

The spike already carries the cell that demonstrates it. `lowbox-no-job` is not
a hypothetical: it is a real process, created the shipped way with the container
applied and no job, and it spawns children freely on every run. A requirement
whose counterexample is already running in an instrument is one to record before
the code that would violate it is written, not after.

## Correction, 2026-08-24 — §4's DACL sentence is necessary and NOT sufficient

§4 says the transport is *"a named pipe created by main with the container SID
in its DACL."* Every word of that is still true and it is not a specification: a
pipe built to that sentence alone **refuses the contained host**. Measured on
this machine, in one run of `scripts/research/lowboxSpike.mjs`, on a pipe
differing from the working one only in its descriptor:

| DACL | the contained cell |
|---|---|
| `D:(A;;GA;;;<container>)` | **refused, EPERM** |
| `D:(A;;GA;;;BU)(A;;GA;;;<container>)` | allowed |
| `D:(A;;GA;;;<user>)(A;;GA;;;<container>)` | allowed — **the shipped spelling** |

An AppContainer token's access check is **conjunctive**: the DACL must grant the
requested access to the token's ordinary identity — its user, or a group it is
in — *and* to the package SID. The container's ACE satisfies half of a two-part
test. What Built-in Users was doing in the spike's other pipes was standing in
for the identity half by accident, and the sentence above was written from a run
in which it was present.

Two further readings, from the same run, because they close a design that had
already been written down here:

- **Instance 0 of a named pipe is not access-checked; every later instance is.**
  `CreateNamedPipeW` for instance 0 creates the object. Instance 1 opens the
  existing object by name, and with `PIPE_ACCESS_DUPLEX` it asks for read and
  write — the same rights a client's `CreateFileW` asks for. So a descriptor
  that does not grant main denies main its own second instance
  (`GetLastError 5`), and `FILE_CREATE_PIPE_INSTANCE` alone is not enough
  (`0x00000004` for `OWNER RIGHTS`: also `GetLastError 5`).
- **Same-user exclusion is therefore not a boundary this DACL can draw.** There
  is no ACE that admits the container and excludes other processes of the user
  running it, because admitting the container requires admitting that identity.
  A one-instance pipe was tried as the way around it — no second creation, so no
  access check against main — and it fails for the same conjunctive reason.

None of this weakens the decision. Invariant 25 contains the *engine*; it does
not defend against the user's own processes, and it never claimed to. What the
correction removes is a *tighter* claim the original sentence invited a reader
to make. The shipped spelling is this user plus the container, and what it buys
over `Built-in Users` is **other users of the machine** — which a single-account
runner cannot measure, and which is stated here rather than recorded as
measured.

The row `IPC — Win32 pipe, the SHIPPED DACL` builds that exact descriptor on
every run of the spike, so the day it stops admitting the container is a red
rather than a discovery during integration.

## Correction, 2026-08-24 — "handed to Node" cannot be done, and the limit is the CRT

§4 also says the pipe is *"created through Win32 with an explicit security
descriptor and handed to Node, not created by Node."* The first half is measured
and stands. **The second half is not achievable from this process**, and every
reading this ADR was written from was an access check at a *client's* open — the
spike created pipe instances and never accepted a connection or carried a byte
over the server half, so *handed to Node* was an inference about the half that
does the work.

Measured, in the run that added `echoWin32` and its control:

| | |
|---|---|
| a pipe **Node** created, same client code | echoed — the control |
| a pipe `CreateNamedPipeW` created, adopted via `_open_osfhandle` | `Unsupported fd type: UNKNOWN` |

That message is what `net.Socket({ fd })` says both for a handle it cannot drive
and for a descriptor that resolves to nothing, so it was not an answer. Two more
readings separated them:

- `_get_osfhandle(3)` in `ucrtbase.dll` returns a handle whose `GetFileType` is
  `FILE_TYPE_PIPE`. The descriptor is sound in the runtime that created it.
- `fstatSync(3)` — node's own C runtime — answers **`EBADF`** for the same
  number.

The descriptor tables are not shared: `node.exe` links its CRT statically, so an
fd minted by any DLL an FFI can reach is meaningless to it. **No handle this
process obtains through an FFI can become an fd node will accept.** The limit is
the CRT and it has nothing to do with pipes, which is why no other pipe flag,
descriptor or instance count would move it.

So the transport's server half belongs to the surface: it owns the overlapped
reads and writes and feeds bytes to `createHostRuntime`. **The architecture
already had this shape and only this ADR's wording did not** — `HostRuntimeTransport`
takes `write(frame)` and the loop takes `receive(chunk)`, deliberately, so that
"a test that must fake a window bridge is evidence the boundary is wrong" applies
to sockets too. What changes is the surface's size, not the seam.

The rejected alternative in this ADR's own list — *creating the pipe with Node
and adjusting its DACL afterwards* — is **not** revived by this. It was rejected
for a window in which the pipe exists with the wrong descriptor, and that window
is unaffected by anything above.

`echoWin32`'s assertion pins the negative result **and its mechanism**: outcome
`error` and a detail naming `EBADF`. A change in either is a red, because a
message-only pin would survive the mechanism moving underneath it.

## Correction, 2026-08-25 — the DACL's first spelling let the host rewrite the DACL

The descriptor the corrections above settled on was
`D:(A;;GA;;;<user>)(A;;GA;;;<container>)`, and `GA` is wrong for the container.
`GENERIC_ALL` maps to `FILE_ALL_ACCESS`, which carries
`STANDARD_RIGHTS_REQUIRED` — so it granted **`WRITE_DAC`** and
**`FILE_CREATE_PIPE_INSTANCE`** to the principal invariant 25 declares *contains
a compromise*, on the object §4 calls a trust boundary.

**Demonstrated in the run that fixed it**, not argued: on the spike's pipe that
still carries `GA`, the contained cell opens it for `WRITE_DAC` and succeeds.

The shipped masks are now:

| principal | mask | what it is |
|---|---|---|
| this user | `0x0012019F` | `FILE_GENERIC_READ｜FILE_GENERIC_WRITE` |
| the container | `0x0012019B` | the same, **minus `0x4`** |

Four readings, all from the shipped factory rather than from a copy:

- The contained cell **still connects** under `0x0012019B`, so the conjunctive
  check does not consume any right the narrowing removed. That was the open
  question and it resolved in the tightening's favour.
- The contained cell is **refused `WRITE_DAC`, error 5**, on the shipped pipe.
- The creator **needs `0x4`**: at `0x0012019B` for both principals, instance 1
  fails with `GetLastError 5` and the factory reports the stage. Instance 0
  creates the object and is not access checked; every later one asks for read
  and write on the existing object, and `0x4` is part of what
  `PIPE_ACCESS_DUPLEX` asks for.
- The **owner** is allowed `WRITE_DAC` on the shipped pipe even though its mask
  does not contain it. An object's owner holds `READ_CONTROL` and `WRITE_DAC`
  implicitly. That cannot be narrowed and does not need to be: same-user was
  already established above as a boundary this descriptor cannot draw.

The masks are numeric because SDDL's file mnemonics cannot express the one that
matters — `FW` (`FILE_GENERIC_WRITE`) includes `0x4`, so `FRFW` for the
container would grant instance creation back.

**What this correction does not claim.** That `WRITE_DAC` is the only right worth
removing, or that `FILE_GENERIC_READ｜FILE_GENERIC_WRITE` is minimal for a host
that only reads and writes framed messages. It is the mask a Node client's
`GENERIC_READ｜GENERIC_WRITE` open requires, and narrowing below it would refuse
the host for a reason unrelated to the threat. A host that opened the pipe with
an explicit mask could go tighter; that is a change to both ends and is not made
here.

## Addition, 2026-08-25 — the reader is a worker thread, and it stops by waking

The correction above leaves the surface owning the reads and writes. **How** it
owns them is decided here, because the property that decides it is one neither
candidate's description covered.

`HostRuntimeTransport` declares `terminate(reason)` as a first-class operation,
deliberately separate from `write`, and Decision 8 kills the host rather than
resuming it. So the transport must come down cleanly **at an arbitrary moment**,
and termination is the half that cannot be retrofitted: a transport that carries
bytes correctly and cannot be torn down has to be rewritten, and by then there is
a runtime loop on top of it.

**Rejected: overlapped I/O polled from main.** A poll loop in the process that
must stay responsive is a latency floor on every frame, paid whether or not
anything is in flight. No measurement is needed to see that.

**Decided: a worker thread that waits over the operation's completion event AND a
stop event.** Not a thread blocking inside `ReadFile` — unwedging one of those
means `CancelIoEx` from another thread, or closing the handle underneath it, and
both are teardown that works on one machine and hangs on another.
`WaitForMultipleObjects` over the two turns a stop into a wait returning, so
nothing is ever interrupted mid-syscall.

`FILE_FLAG_OVERLAPPED` on `CreateNamedPipeW` follows from that, and is in the
shipped surface for this reason rather than for throughput.

Measured by `scripts/research/transportTeardown.mjs`, on the shipped pipe, seven
cases on the Windows containment jobs:

| the reader is | it exited after the signal |
|---|---|
| waiting for a client | **10ms**, code 0 |
| waiting for bytes | **7ms**, code 0 |

**And the rejected shape was measured too**, by mutating the wait to one handle —
which is exactly what blocking in `ReadFile` amounts to. Both cells wedge: the
budget expires with the thread alive and the exit code is `null`, at 2010ms and
2015ms. So the second handle is not defensive; it is the whole difference.

Three further facts the probe settled, each of which would have changed the
adapter:

- **A reader has TWO waits, not one.** The probe's first version issued
  `ReadFile` straight away and got `ERROR_PIPE_LISTENING`: a server instance
  cannot be read before a client connects. The wait for a client is where a
  `terminate()` most often lands — a host that never connects is precisely what
  Decision 8 kills for — so a design stoppable only in the second wait would be
  stoppable only in the case that does not matter.
- **Handles cross to a worker as addresses.** Worker threads share the process
  handle table, and `postMessage` carries structured-cloneable data rather than
  koffi pointers, so the handle travels as a numeric address. Had that failed,
  the pipe would have to be created inside the worker, which moves where
  `createHostPipe` is called.
- The stop event is **manual-reset**, because a stop is permanent: an auto-reset
  event consumed by one waiter would leave a second reader waiting on a
  transport that has already been told to stop.

### Correction to the above, 2026-08-25 — the millisecond figures are one machine's

The table reads *"seven cases on the Windows containment jobs"* and then gives
`10ms` and `7ms`. Both halves are true and the sentence they form is not.

The containment jobs assert a **bound** — that the reader exits within 2000ms and
with code 0 — and that is all this project can read from them without owner
authentication, because a job's log is not public and only its step conclusions
are. **The figures are the developing machine's**, and they move run to run: 10ms
and 7ms, 14ms and 8ms, 4ms and 4ms across the runs taken that day.

So the correct statement is: the design is asserted on three Windows builds and
**timed on one**. The one-handle mutation's 2010ms and 2015ms are the same — this
machine, and against a 2000ms budget, which is where those two numbers come from
rather than from the failure taking exactly that long.

Nothing about the decision changes. What changes is that a reader could have
taken the table as evidence that the containment images exit in single-digit
milliseconds, which nothing here has measured. Recorded under finding CCCC-1
because the shape is the one item 7 names: a compound claim whose live clause
vouches for the dead one beside it, written an hour after the measurement it
describes.

### Addition, 2026-08-25 — a waiting reader cannot be told anything, so writes do not travel by message

The reader thread blocks in `WaitForMultipleObjects`, which means it is not
running JavaScript. **A message sent to it while it waits is not delivered until
the wait returns** — measured, and with the control that makes the silence mean
something:

| the reader is | a message sent to it |
|---|---|
| idle in its own event loop, before any Win32 call | acknowledged |
| inside either wait | **nothing within 750ms** |

The acknowledgement for the second one does arrive — after the stop event fires
and the wait returns. So the port is not broken and the message is not lost; it
is queued behind a thread that cannot run.

**This rules out the simplest write path.** `postMessage` into the reader would
mean frames sit in a queue until something unrelated wakes it, which is the
opposite of what a transport owes its caller. The write side therefore needs a
mechanism that does not require the reader to run JavaScript, and the candidates
are: a **third handle** the same thread also waits on, with the frame in shared
memory; a **second thread** for writes; or **main issuing overlapped writes
itself** and reaping completions when it next has business rather than on a
timer. That choice is not made here.

**The third candidate's premise is now measured, which is what it needed rather
than an argument.** It is the smallest by a wide margin — no shared buffer, no
second thread, and nothing to tear down, which is the property that decided the
read side — and it rested on one unmeasured claim: that main never blocks.
`scripts/research/transportWrite.mjs`, seven cases:

| | |
|---|---|
| 64 × 4096 bytes into a peer that never reads | slowest **1ms**, total **3ms** |
| still outstanding when reaped before the peer drained | **63 of 64** |
| collected non-blockingly once it had drained | all, 4096 bytes each |
| delivered to the peer | 262144 of 262144 |

The second row is the one that makes the first evidence rather than a
coincidence of buffer sizes: if every write completed inline the kernel had
absorbed everything, and *no write blocked* would be true for a reason that says
nothing about a full pipe. Sixty-three were genuinely queued, and main still
never waited.

`GetOverlappedResult` with `wait` false reports `ERROR_IO_INCOMPLETE` for those,
so reaping can say *not yet* without blocking — which is the whole of what "reap
when main next has business" requires.

So the candidate is viable and the choice can be made on evidence rather than on
which description sounded lighter. It is still a choice, and it is still not made
here: what changes is that one of the three no longer rests on a claim nobody had
run.

Two further facts, both found by the probe rather than by reasoning:

- **A worker holding a `parentPort` message listener does not exit.** The
  listener is an active handle in its event loop, so a reader that registers one
  outlives its Win32 work. Measured by adding the acknowledgement listener: the
  connect cell's worker then outlived its 2000ms budget with everything else
  unchanged, and the probe reported a wedged reader that was not wedged. The
  shipped reader must `unref` its port or end explicitly.
- **`OVERLAPPED.hEvent` is the fourth pointer-sized field, at offset 3.** The
  probe had it at offset 4, so `hEvent` was NULL and the kernel signalled the
  file handle instead of an event. The read cell passed anyway for several runs,
  because the client happened to connect before `ConnectNamedPipe` was issued and
  the call returned `ERROR_PIPE_CONNECTED` without needing the event — the cell
  was being SET UP by a race. Adding the handshake moved the timing by a few
  milliseconds and it stopped reaching its wait at all. Its assertions had been
  about the stop event, which is a different handle and did work, which is why
  nothing showed.

### Correction, 2026-08-25 — the whole-path control compared a byte COUNT, and ordering is the property the third candidate rests on

The section above says the probe's last row is a control on the whole path. The
row is `delivered to the peer | 262144 of 262144`, and what the case compared was
`received.reduce((sum, chunk) => sum + chunk.length, 0)` against
`FRAMES * FRAME_BYTES` — **a length sum**. Every clause of the sentence beside it
was nearly true, which is why it read as a content check.

That is not only a comment defect. The pipe is created in BYTE mode
(`CreateNamedPipeW`'s pipe mode is 0) and §4 above puts length-prefixed framing on
that stream. With 63 writes outstanding on one handle, whether completions
preserve issue order decides whether the framing holds — a reorder desynchronises
the length field **from our own side**, which is the hazard §4 reasoned about
arriving from the peer. Sixty-four frames of 4096 identical bytes sum to 262144 in
any order, so the defect that would sink the candidate produced the reassuring
answer, inside the control added to be the whole-path control.

Each frame now names its own index — filled with `index % 256` and carrying
`index` as a little-endian uint32 at offset 0 — and the received stream is
compared byte for byte against the concatenation main issued. Nine cases; the two
that are new:

| | |
|---|---|
| the stream the peer received, against what main issued | **identical**, 262144 bytes, first difference none |
| CONTROL: no two frames carry the same bytes | 64 distinct of 64 |

Both were mutated before the reading was taken:

- issuing two frames in exchanged order left the byte count at 262144 and
  reddened the new case at *byte 0, inside frame 0: expected 0, received 1* —
  the failure the old fixture could not distinguish from success;
- filling frames with `index % 2` and dropping the uint32 reddened the
  distinctness control at *2 distinct frames out of 64*, while the ordering case
  still reported *in issue order* — which is the blindness that control exists to
  announce rather than to survive.

**The reading: order is preserved.** 64 frames, 63 outstanding at the moment of
reaping, delivered to the peer in issue order, byte for byte. The uint32 prefix
rather than the fill alone because above 256 frames two would share a fill value,
and a fixture that discriminates only while a constant stays small stops
discriminating without saying so.

**What that covers, stated so it is not read wider than it is.** MEASURED: up to
63 writes outstanding at once on one handle, issued into a peer that is not
reading, drained afterwards — the state the third candidate puts main in. NOT
MEASURED: a batch issued while the peer is actively draining, so inline and
pending completions interleave. The probe records the reasoning instead of
building that case, and records it AS an argument: a write completes inline only
when the pipe has room, and room exists only once the bytes ahead of it have been
consumed, so an inline completion cannot be issued while an earlier write on the
same handle still holds bytes in the buffer. Constructing the interleaving would
mean starving a reader at a rate tuned to make some writes pend and others not,
which is a case that passes or fails on the runner's speed.

### Decision, 2026-08-25 — main issues the overlapped writes, and the outstanding set is bounded

The addition above left three write mechanisms on the list and declined to
choose. **The third is taken:** main issues overlapped `WriteFile` calls itself
and reaps their completions when it next has business. The reader thread reads;
it does not write.

The reasons are structural rather than preference, and none of them is *it
sounded lighter*:

- **Nothing to tear down.** That property decided the read side and it decides
  this one. The second candidate adds a thread and therefore a second teardown
  problem, immediately after a unit spent measuring the first. The first adds a
  third handle to the reader's wait plus a shared-memory protocol, and sequences
  writes against read completions inside the state machine that is now correct.
- **It adds no native boundary.** Main already binds Win32 through koffi for
  host creation (`win32HostSurface.ts`) and pipe creation (`win32PipeSurface.ts`)
  — B7's two sanctioned adapters. Writes there register into a boundary that
  exists; candidates one and two put FFI inside a worker as a third.
- **The latency objection was measured away.** 64 writes into a peer that never
  reads, slowest 1ms, 63 genuinely outstanding when reaped, order preserved.

**One argument previously made for the worker is withdrawn as simply wrong.** It
was written here that a worker "keeps the `any` boundary in one module that never
touches the UI thread". Main is not the UI thread — the renderer is — and main
already carries two such modules. The sentence compared the candidate against a
constraint that does not exist.

Three conditions come with the decision, and the first is already met:

1. **Ordering is measured, not assumed.** The correction above. This is the
   premise the choice rests on: overlapped writes issued from one place, with a
   length-prefixed framing on a byte stream, are only safe if completions
   preserve issue order.
2. **The outstanding set is BOUNDED, and exceeding the bound terminates the
   host.** A peer that stops reading makes main accumulate `OVERLAPPED`
   structures and pinned buffers without limit, in the process that carries
   §9.17's budget. The measurement above wrote 256KB into a silent peer and did
   not test a bound, because there is not one. Decision 8's shape already fits —
   kill, never resume — so the overrun is an ending rather than a warning, which
   makes the unbounded state unrepresentable rather than monitored (B5).
3. **"When main next has business" is defined as: on the next write, and on
   `terminate`.** Nothing else, and no timer. The residual that leaves is stated
   rather than discovered: a transport that writes once and then goes quiet holds
   that frame's buffer and `OVERLAPPED` until it ends. That is bounded by the
   same limit as condition 2 — at most `limit` frames pinned while idle — and it
   is the price of having nothing that runs on its own.

**This falsifies a paragraph in `apps/desktop/src/hostTransport.ts`**, which says
the channel "owns the pipe handle … and does the overlapped reads and writes".
It will read *reads*, corrected in the commit that builds the write side rather
than left standing beside a new section — the compound-claim shape CLAUDE.md item
7 names, where the live clause vouches for the dead one.

### Addition, 2026-08-25 — abandoning outstanding writes, and the wait that would hang main

`hostWriteQueue.ts` hands every remaining write back in one `abandon` call and
says why — releasing an `OVERLAPPED` the kernel may still be writing into is the
classic overlapped-I/O defect. What it does not say is how the adapter makes that
safe, because nothing had measured it. Five cases in
`scripts/research/transportWrite.mjs`, on a second pipe with its own peer that
never reads:

| | |
|---|---|
| outstanding when the cancel was issued | **63 of 64** |
| `CancelIoEx(handle, NULL)` | accepted |
| every cancelled write collectable, polled | **0ms**, 0 unresolved |
| reporting `ERROR_OPERATION_ABORTED` | **63** |

`CancelIoEx` and not `CancelIo`: the latter cancels only the calling thread's
I/O, and main issuing the writes while teardown may be reached from anywhere is
exactly the case that distinction exists for.

**Two things fell out of the resolution tests, and one of them changes the
adapter.**

**Windows separates *cancelled something* from *there was nothing to cancel*.**
Draining the peer before the cancel made `CancelIoEx` return **false** with
`GetLastError` **1168** — `ERROR_NOT_FOUND`. So the adapter does not need a
count of its own to know whether the call did anything, and a false return is
not automatically a failure.

**And a cancel that did not happen makes the wait unbounded.** With the
`CancelIoEx` call replaced by `true`, the probe using `GetOverlappedResult(…,
wait: true)` ran to an external `timeout 25` and exited **124** — it hung. That
is the hang the read side was redesigned to avoid, arriving on the write side, in
the process that must stay responsive.

Two consequences:

- **The adapter's `abandon` must not wait unconditionally.** It waits only after
  a cancel it has seen succeed, and treats any failure other than
  `ERROR_NOT_FOUND` as terminal *without* waiting. Waiting after a failed cancel
  is the one shape that hangs main.
- **The probe polls with `wait` false rather than waiting.** The property the
  adapter needs is that completions become *available* promptly after a cancel,
  and a wait on an available completion returns by definition. Polling measures
  the same fact and cannot hang: with the same mutation the polled version exits
  **1** naming *63 of 64 were still incomplete after 250ms*, where the waiting
  version produced a job timeout. A probe that hangs in CI is worse than no
  probe, which this repository learnt from the teardown instrument (CCCC-3) and
  applied here before being bitten rather than after. What it gives up is
  exercising `wait` true itself, and that is stated in the file rather than
  assumed away.

### Addition, 2026-08-25 — a worker thread is Node mode, and the import SUCCEEDS

The reader is a `worker_threads` Worker inside the Electron main process, and
where its file lives is decided by CLAUDE.md's placement rule: *anything that
runs in Node mode lives outside `desktop`*, because `apps/desktop/src/` is
exempted from the Electron-import ban as a **proxy** for "runs inside Electron"
— a proxy that rule records as having failed three times. Nobody had asked the
question of a worker thread, and the rule's own instruction is to ask which mode
a file runs in.

Measured before a line of the reader was written, by
`scripts/research/workerMode.mjs` driving a harness under the pinned Electron
binary:

| | main | worker thread |
|---|---|---|
| `process.type` | `"browser"` | **`undefined`** |
| `process.versions.electron` | 43.4.1 | **43.4.1** |
| `import('electron')` | a module | **a module** |
| the module carries `app` | **yes** | **no** |

Main's row is the control, and it is not decoration: without it *the worker could
not* is indistinguishable from *this harness cannot import Electron at all* —
refusal and impossibility producing one observation.

**So a worker thread is Node mode, and this is the fourth failure of the
`apps/desktop/src/` proxy — the quietest of the four.** The other three broke at
the import. This one *succeeds*: a file in `apps/desktop/src/` that imports
`electron` and runs in a worker receives an object, not an error, and fails later
at the first property access, where nothing points back at the import. The
runtime is the Electron binary — `process.versions.electron` is set — while the
APIs are absent, which is exactly the pair that makes a directory-shaped proxy
wrong.

**The placement that follows**, and it is the same split ADR-0022 made for the
host: the part that runs in Node mode lives outside `desktop`, and the factory
that creates it lives in `apps/desktop/`. The reader worker's body is therefore
not a `desktop` module, whatever else it needs.

The claim carries an expiry no document can enforce, which is why it is a probe
rather than a paragraph: whether a worker sees Electron's module is a property of
the **runtime**, and a version bump is the event that would change it in silence.
It runs on Windows only — on Linux Electron needs a display server and hangs
without one rather than failing, so a decline there is legitimate.

### Correction, 2026-08-25 — the interleaved mix is the ORDINARY state, and the recorded reason was the wrong one

The first 2026-08-25 correction above says the unmeasured case — inline and
pending completions interleaving — could only be constructed "by starving a
reader at a rate tuned to make some writes pend and others not". That sentence is
true about a **fixture** and misleading about production, where it reads as *this
state is rare*.

It is not rare. **It is what a host reading at any moderate rate produces
continuously**, which makes the sentence exactly the wrong thing to have written
down: the next reader takes an untested branch for an unusual one.

**And the reason it is safe was never recorded, because the constructability
sentence occupied the place where it belonged.** The protection is structural,
not statistical: `hostWriteQueue.ts` keeps ONE `queued` list, its collect walks
all of it rather than stopping at the first pending, and `outstanding()` returns
that list's length. So the mixed state is the union of two branches the cases
already exercise separately, and the accounting cannot diverge between them
because there is only one of it.

Recorded as a correction rather than an edit: what was believed at the time is
the record. `transportWrite.mjs`'s header is a live specification and its body is
edited true in the same commit, which is the other half of that rule.

The constructability point survives only as the reason no fixture forces the mix.
It is not the reason the state is safe, and it was standing in for one.

### Addition, 2026-08-25 — the cancel-failed branch, and why the count could not separate it

`abandon` has two paths and only one had a case (finding DDDD-8). When
`CancelIoEx` fails for a reason other than `ERROR_NOT_FOUND` the writes are
still the kernel's, so nothing is freed and nothing is polled — and nothing
reached that branch, because the mutation that removed the cancel exercised the
*poll timeout* instead, which is the other path.

**The fixture is one the absent guard would let through:** close the pipe handle
first, so the cancel is made against a handle that no longer exists and fails
with `ERROR_INVALID_HANDLE` rather than `ERROR_NOT_FOUND`. That is a real
composer ordering, not a hypothetical.

| | |
|---|---|
| outstanding when the handle went away | **31 of 32** |
| stranded by the failed cancel | **31** |
| time taken | **0ms** |

**And the count does not separate the branch — only the time does.** Measured by
inverting the test: the polling path strands all 31 **too**, having first spent
the full 250ms budget. The reason is worth having, because it is not what the
code's first comment claimed: with the handle closed,
`GetOverlappedResult(…, wait: false)` keeps answering `ERROR_IO_INCOMPLETE`. It
reads the request's own status, and the status of a request whose handle has gone
away does not move. So the poll can *never* settle those writes, and the branch
buys 250ms per teardown against no different outcome.

The case therefore asserts the elapsed time alongside the count, and the comment
in `win32PipeSurface.ts` says which half is load-bearing. A case that asserted
only *everything was stranded* would have passed against the branch being
deleted.

### Addition, 2026-08-25 — the reader thread exists, CCCC-2 is closed, and a chunk weighs more than it carries

The read side is built: `packages/nodemode/src/readerWorker.ts`, in that package
because it runs in Node mode (ADR-0024), with the stop event and the handle
addresses supplied by `createWin32ReaderControl` in `win32PipeSurface.ts` — the
same native boundary as creating the pipe.

**CCCC-2 was that `proof:teardown` measures termination and nothing about bytes
crossing**, so a reader that ended cleanly having read nothing satisfied it.
`scripts/research/readerWorker.mjs` drives the shipped reader over a pipe from
the shipped factory, eight cases:

| | |
|---|---|
| bytes the client wrote, delivered | **8192 of 8192**, in write order |
| chunks they arrived in | **3** |
| the reader ended after the stop event was signalled | **15ms** |
| what it said | *stopped while waiting for bytes* |

**Its load-bearing case is that they arrived in more than one chunk.** Written
as a single batch first, all sixteen frames landed in ONE read — the client had
finished writing before the reader's first `ReadFile` completed and a 64KB read
buffer takes 8192 bytes without noticing — and every other case passed while the
loop's second iteration, where a transport spends its life, had never executed.
The fixture now writes in two batches and waits for the first to be *delivered*,
which makes the second read a certainty rather than a race.

Mutated to the rejected design — the wait watching the read alone — the stop
cases go red at **2006ms with the thread alive and no ending**, while the
delivery cases stay green. That is the correct separation: a one-handle reader
reads perfectly well and cannot be told to stop.

**A CHUNK WEIGHS MORE THAN IT CARRIES, and this is the measurement worth
keeping.** Posting `buffer.subarray(0, n)` was tried and every case stayed green,
which is where the write side's copy also sits — a non-biting mutation. The
reason it is wrong is not aliasing: `postMessage` structured-clones
synchronously, so a view never sees the next read's bytes. It is that **cloning
a TypedArray clones its entire underlying `ArrayBuffer`.** Measured: a 512-byte
view into a 64KB buffer arrives with `byteLength` 512 and `buffer.byteLength`
**65536**, while `Uint8Array.from` arrives with both at 512.

So a reader posting views copies its whole read buffer across the thread
boundary on every chunk, whatever the read returned — a 128× amplification at
these sizes, in the process carrying §9.17's budget. Finding that mechanism is
what turned a mutation nothing could catch into a case that catches it: the
probe now reads each chunk's underlying width before copying, and re-running the
mutation prints `{"carried":512,"weighed":65536}`.

**Nothing is sent to the reader**, and it registers no `parentPort` listener. One
would be an active handle keeping the thread alive past its Win32 work — measured
on the probe that first added an acknowledgement — and it could not be delivered
anyway while the thread is inside its wait, which is where it spends its life.
Main says one thing, *stop*, by signalling an event the wait is already watching.

### Addition, 2026-08-25 — the write probe's frame size was the one that hides a pooled payload

Taken because the reader's clone-size finding said the write side's copy deserved
the same second look, and it did.

The adapter copies with `Buffer.from(frame)`, and **Node pools that copy** for
anything under `Buffer.poolSize / 2`. Measured:

| copy size | `byteOffset` | underlying buffer |
|---|---|---|
| 64 | 416 | 8192 |
| 512 | 528 | 8192 |
| 2048 | 1088 | 8192 |
| 4095 | 3184 | 8192 |
| **4096** | **0** | **4096** |

`transportWriteSurface.mjs` used `FRAME_BYTES = 4096` — **exactly the size that
is not pooled** — so every case handed `WriteFile` a payload starting at offset
zero. A real transport's frames are whatever a message serialises to, which is
mostly under that.

If the offset were dropped anywhere on that path, every sub-4096 frame would
write bytes belonging to another allocation in the shared pool, and no fixture
here could have seen it: item 2's *easy shape only* and item 4's *never build a
fixture the bug also handles correctly*, meeting in one constant.

**koffi passes the view's start, so the shipped code was right — and unproven.**
A fifth phase writes eight 512-byte frames through the shipped queue and compares
the bytes. Mutated by passing `Buffer.from(payload.buffer, 0, payload.length)` —
the offset dropped — the new case reddens **alone**.

### Correction, 2026-08-25 — `Buffer.poolSize` is not the same on both machines, and the table above is one of them

The table above is this developing machine's, and the sentence that followed it —
*4096 is exactly the size that is not pooled* — is **not a property of Node**. It
is a property of `Buffer.poolSize`, which was read at **8192** here and at
**65536** on the CI runners, both on 2026-08-25 from this probe's own failure
output.

At 65536 the threshold is 32768, so a 4096-byte copy is pooled too — it landed at
byteOffset **21504** on the runners. Which means **the earlier phases were
already writing offset payloads there**, and the blindness the addition above
describes was this machine's, not the probe's.

Two things follow, and the second is the one worth carrying.

The control was corrected twice and reddened `main` both times. Its first version
asserted a single sample lands at a non-zero offset, which fails at every pool
refill — measured at 2 of 40 here, and 0 of 64 pool positions for the two-sample
form that replaced it. Its second still asserted that a 4096-byte copy lands at
offset 0, which is the local accident restated. It now asserts only that
`POOLED_BYTES` is pool-eligible wherever it runs, which holds under both
readings.

And **a figure read on one machine is a figure about that machine** (B6). The
first version of this addition put a six-row table into an ADR without saying
where it was read, which is exactly the shape B6 names — a number that is a guess
wearing a measurement's clothes, except this one really was measured, on one of
two machines that disagree. The phase is still right and its value is larger than
first stated: it removes the dependence on `poolSize` altogether rather than
covering a gap that existed only locally.

## Decision 9 — a dead host is rebuilt, and the three questions a first implementation would otherwise settle silently (decided 2026-08-25)

Session lifetime needs no amendment, and that was **checked rather than read off
a summary**. `docs/ARCHITECTURE.md` §2 states that per document
`DocumentService` owns "canonical bytes, lazily-created engine handles
(invalidated together on any mutation), the command log and checkpoints, and the
originating `FileHandle`" — a cache that can be thrown away and rebuilt, not the
document. And Decision 8's subject, in its own body, is a host **created** with
the container applied and `AssignProcessToJobObject` failed: the partly-contained
state, two of three *at birth*. Its "never resume" governs creation. Nothing in
it reaches a properly contained host that later dies.

**But *handles are a cache* settles only that a dead host MAY be rebuilt.** It
settles none of the three below, and each of them is otherwise answered by
whatever the first implementation happens to do — which is the one
reasonable-looking exception the stage audit's item 6 exists to catch. They are
decided here, before the supervisor is written, so that the answer is a decision
with a reason rather than a property discovered afterwards.

None of the three is B4. Each registers into the supervisor being written; no
seam is bent, and 9c is written the way it is *because* the alternative would
bend one.

### 9a. The rebuild is bounded per document, and the bound is a decision rather than a derivation

**The failure this bounds.** If the host died because of the document, the next
command against that document kills the rebuilt host too: open, crash, rebuild,
retry, crash. It is user-driven rather than automatic, so it is not a runaway —
but it is an unbounded loop with a hostile input at the centre of it, and
invariant 25's premise is that a host death is a plausible compromise signal
rather than a hiccup.

**The requirement.** The supervisor holds a consecutive-failure count per
`DocId`. A host death increments the count of every document that had a call
rejected by it. **Any call the host answers resets that document's count to
zero.** At **2**, the document is *poisoned*: no session is rebuilt for it, and
`document.execute` against it is refused with a **declared** code rather than
with `internal`.

**Why 2.** The only thing a retry tells you is whether the failure is
deterministic, and one retry tells you that. A second retry re-derives an answer
already in hand while feeding the suspect input to a fresh process again. The
number is not derivable from anything cited in this ADR and is written down here
with its reason precisely because it is a choice.

**Why reset-on-success is what makes the plain counter correct.** One host per
engine means a death can reject calls for documents that had nothing to do with
it, and counting those looks like poisoning the innocent. It is not, because the
innocent document's *next* command succeeds against the rebuilt host and puts it
back to zero. A document only reaches 2 by failing twice with no success in
between, which is the deterministic case the bound is for.

**Why the document is the unit.** The input the host chokes on is that
document's bytes. A per-host or per-command counter would bound the wrong thing:
the loop is reproduced by whoever holds the bytes.

**What poisoning is NOT.** It is not containment. Containment is the kill, and
the kill has already happened by the time this count is read. Poisoning bounds a
loop and gives the user an answer.

**Why refusing beats closing the document.** A poisoned document is still
**saveable**: main holds the canonical bytes and never parses them — which is
§9.17's own stated premise for main's budget — so an unavailable engine does not
put the user's work out of reach. Closing the record would discard the command
log and the dirty state to report an engine fault, which is destroying the thing
the failure did not touch.

**Why a declared code and not `internal`.** `packages/contract`'s `document.execute`
already separates the two by name: `document-not-open` and `document-busy` are
*outcomes*, and everything else is a *defect* reported as `internal` with the
diagnostic kept main-side. A poisoned document is a decided outcome — the
supervisor decided it — so reporting it as a defect would file a decision as an
inconsistency. The code is added to that channel's list and owes the renderer's
mapping, which is ordinary definition-of-done work rather than an amendment.

Rejected:

| alternative | why not |
|---|---|
| no bound; rebuild for ever | the loop above, with invariant 25's premise saying what is at the centre of it |
| **N = 1** | cannot separate a host killed for a transient reason — a job limit, an OS decision — from one the document kills every time. That separation is the entire content of a retry |
| attribute a death only when that document's call was the **sole** one in flight | evadable by concurrency, needs the supervisor to hold a call-to-`DocId` map, and buys nothing once reset-on-success exists |
| poison, then **close** the document | discards intact canonical bytes and an intact command log to report a fault in neither |

### 9b. A host death is reported on the shell's failure sink, as a named event

**The failure this closes is one this repository has already paid for.** The
transport's `ended` sink is required by type, which is right, and a composition
root that wires it to a stub reproduces the preload defect exactly: a failure
channel a runtime announces on, with nothing subscribed. `shellFailure.ts` exists
because of that defect and states the rule in its own header.

**The requirement.** `ShellFailureEvent` gains `engine-host-gone`. The supervisor
subscribes the transport's `ended` and reports the `TransportEnd`'s `by` and
`detail`, plus the `HostTermination` code where the ending carries one.

**Why that sink and not `Incident`.** `Incident.channel` means *the IPC channel a
failure was crossing when it did not cross*. A host death has no IPC channel, and
putting one there would make the field mean two things a reader cannot tell
apart — which is the objection `shellFailure.ts` already records, in those terms,
against putting lifecycle failures in `Incident` at all.

**Why a new member rather than `child-process-gone`.** That member is Electron's
event for a process Electron created. The engine host is a process **we** create
(ADR-0022), announced by our own transport, and a shared name would say the
runtime told us when it did not. `ShellFailureEvent`'s own comment is "Named, not
inherited"; the type's doc, which scopes it to "the failures Electron announces",
is widened in the same commit — the reason the type exists is the *subscription*,
not the identity of the announcer.

**The user-facing half is separate and is not this.** Calls in flight reject with
a declared code, which `packages/kernel/src/host/client.ts` already does. Two
audiences, two mechanisms; a log line is not a report to a user and a rejected
promise is not a diagnostic.

> **CORRECTION, 2026-08-27 — what was built reports the `HostTermination` ALONE,
> and the requirement above still asks for three things** (findings GGGG-1 and
> GGGG-2). The requirement reads *"reports the `TransportEnd`'s `by` and
> `detail`, plus the `HostTermination` code where the ending carries one"*.
> `describeEngineHostGone` takes `{ code, detail }` from the termination and
> nothing from the transport end. The reasoning was written at the code and not
> here, which is the wrong direction: an auditor checking whether 9b is
> implemented opens **this** document, counts three reported things, finds one,
> and either files it as incomplete or restores `by` — reintroducing exactly what
> the code comment exists to prevent.
>
> **`by` is folded into the code, so passing it would be two fields that can
> disagree about one fact.** `engineHostConnection.ts`'s `reasonFor` decides the
> termination before this is called: a violation the client raised keeps that
> violation's own code; `by: 'peer'` with nothing raised becomes
> `connection-lost`; `by: 'us'` with nothing raised becomes `shutdown`. The code
> therefore determines `by`, and the distinction the mapping exists for survives
> intact — *a host that crashed and a host we killed produce the same silence on
> the pipe, and only the first is a defect.*
>
> **`detail` was the second departure and it had not been considered**, only
> substituted — GGGG-2 caught the sentence quoting *"`by` and `detail`"* and
> answering for `by` alone. `TransportEnd` and `HostTermination` carry two
> distinct diagnostic strings, so this needed a reading rather than an argument.
>
> **Read, and it is a no-op in the case that matters.** `reasonFor` returns
> `{ code: 'connection-lost', detail: end.detail }` and
> `{ code: 'shutdown', detail: end.detail }` — the transport's own detail passed
> through **verbatim**. So on both non-violation paths the two details are the
> same string, and the worry that the informative one is dropped where no
> termination was constructed for a specific cause does not arise: that is
> precisely the path that forwards it. On the violation path the detail is the
> client's own, which is the better of the two there, because the client is what
> detected the violation.
>
> So the requirement is met in substance by one field, and this is recorded
> rather than reworded because the sentence above is what a reviewer reads first
> and what was actually built is one field, not three.

### 9c. Other documents are not drained, and the rebuild is entered through their lanes

This is the genuinely new part, and *handles are a cache* says nothing about it.
One host per engine plus §7's per-document serial lanes (ADR-0009) means one host
death unwinds N lanes at once.

**In-flight calls reject. That is a deduction, not a decision** — the answer can
never arrive.

**Queued commands are the decision, and they are neither drained nor failed.** A
queued command has not touched the host, and the canonical bytes it will run
against are intact in main. Failing it would report a fault it did not have.

**The requirement.** At the moment the ending is observed, the supervisor enters
**each** document's lane through `DocumentService.run` with an entry that awaits
the host rebuild and reopens that document's session inside the lane.

Three properties follow from that placement, and none of them needs a check:

- **Ordering.** The reopen entry is queued at *death* time, so it sits ahead of
  every command the user issues afterwards. Wiring it the other way round — build
  the host, *then* enter the lanes — leaves a window in which a command queues in
  front of the reopen and finds no session.
- **Serialisation.** Queued work for a document sits behind that document's
  reopen, in the order the lane already guarantees. Nothing drains anything.
- **A document closed in the meantime is skipped by the seam.** `run` is
  get-or-miss on the record, so it refuses rather than resurrecting.

**What this costs, stated rather than discovered:** a rebuild long enough to
saturate a lane's queue bound turns some commands into `DocumentBusyError`. That
is a declared outcome whose renderer answer is to back off, so it is the right
shape — but it is a real behaviour change under a slow rebuild and is named here
so nobody later reads it as a bug.

**Why the session is not created at the lookup instead.** `SessionLookup` is
**get-or-miss, never get-or-create**, for ADR-0009's stated reason: a lookup that
creates would mint a session for a closed `DocId` and run a command against a
torn-down document. Widening it to create — even conditionally, even from inside
the lane where the record is alive by construction — changes a seam
`documentCommands.ts` owns and documents at length, and changing a seam to fit a
feature is B4. The eager, lane-entered rebuild needs no such change, which is the
argument for it rather than a happy accident of it.

**Why not rebuild only on demand.** Then the ordinary post-crash path is
`MissingSessionError`, which that module defines as a **defect** reported as
`internal`. A decided, recovered-from event would arrive at the renderer wearing
an inconsistency's clothes.

**The rebuild set is derived, and the derivation runs the dangerous way (item
4c).** The set comes from the supervisor's own session map, and the failure to
fear makes that set *smaller* — a document missing from it is one that silently
never gets a session back, whose next command is then a `MissingSessionError`. A
count derived from a collection cannot disagree with that collection, so the
anchor is outside it: `DocumentService.size` is the open-document count, and
after a rebuild *open minus poisoned* must equal the sessions held. That needs no
enumeration the kernel does not already expose.

**What is still owed against a running host** and is a `docs/FEATURES.md` row
rather than a claim here: that a killed host actually recovers. `documentCommands.ts`
has named that as owed since ADR-0009; this decision is what that row will prove,
and none of the three above is measured yet.

### Correction, 2026-08-25 — 9a defined poisoning and never defined RECOVERY (finding DDDD-16)

9a said what poisoning is, why the bound is 2, why the document is the unit, what
poisoning is not, why refusing beats closing and why the code is declared. **It
never said how a document leaves the poisoned state**, which is the omission
Decision 9 exists to prevent, one level down: *never*, *until close-and-reopen*,
*on an explicit user retry* and *on the next successful host build* are four
materially different products, and the supervisor would have picked one silently.

**The answer needs no new mechanism, because `DocId` already has the lifetime.**
ADR-0009 fixes that `DocId` is **minted, never derived** — 256 random bits per
open — and `documentService.ts` mints one inside `#openNow`, with a comment
rejecting a reusable counter by name because a reused id lands a late message on
a different document (invariant L10).

So the requirement is: **the failure count and the poison live on the
supervisor's per-document state, whose lifetime is the record's** — the same rule
the lane and the command log already follow, and the same reason. Closing and
reopening a document mints a fresh `DocId` with no entry, so recovery is a
property of the existing design rather than a step somebody has to remember to
implement.

That also makes the worst of the four **unrepresentable** rather than rejected
(B5): *never, for the life of the process* has no key to live on.

> **NOTE, 2026-08-26 — the property held as a design and not as a mechanism for
> the whole interval between this correction and `EngineSessions` being wired,
> and nothing said so** (finding FFFF-1). *"The count and the poison live on the
> supervisor's per-document state, whose lifetime is the record's"* is written
> here in the present tense, and the B5 claim above rests on it entirely: the
> unrepresentability of *never, for the life of the process* is exactly the claim
> that no entry outlives its record.
>
> When `EngineSessions` first landed it carried a `release(docId)` method with
> **no production caller** — two test callers and nothing else — so an entry
> would have outlived its record the first time a document was closed, and the
> B5 claim would have been false at the moment it was most relied on.
>
> Closed by registering rather than by adding a caller: `releaseOnClose` is typed
> as `DocumentTeardown`, and the composition root hands it to `DocumentService`
> at construction. `DocumentService` is the only component that knows a record
> ended, so nothing has to remember the supervisor exists.
>
> Recorded rather than reworded because the shape recurs and the wording above is
> not what was wrong. **A decision that says a lifetime is X is a promise that
> something enforces X**, and the interval between deciding and enforcing is
> invisible in both documents — the decision reads as delivered, and the code
> reads as complete because the method exists. What makes it findable is asking
> who *calls* the thing the decision names, which is a search, not a reading.

The other two are rejected with mechanisms rather than preferences:

| candidate | why not |
|---|---|
| reset on the **next successful host build** | a host building fine says nothing about a document's bytes. It would clear the count of exactly the document that kills the next host — the loop restored, with a mechanism that looks like a repair |
| a dedicated **"try again"** affordance | close-and-reopen *is* an explicit user act with this effect. A one-click retry puts a human inside the loop and makes the second attempt cheaper than the first, which is the wrong direction for a bound whose premise is that a host death may be a compromise signal |

### Correction, 2026-08-25 — the innocent-document claim was stronger than its mechanism supports (finding DDDD-17)

9a said: *"A document only reaches 2 by failing twice with no success in between,
which is the deterministic case the bound is for."* **The first clause is true
and the second does not follow.**

The count increments for every document that had a call rejected by a death. A
document with a call in flight at **two successive deaths caused by a third
document's bytes** reaches 2 with no success in between, having caused neither.
Reset-on-success does not save it, because it never got a success — that is the
condition it was in.

**The residual is narrow and it is not closed.** An idle document is never
incremented, so this needs one busy at both deaths. It stays open because every
mechanism that would close it is **attribution**, which 9a rejected as evadable
by concurrency and as buying nothing — and that rejection is unchanged. What
repairs the case instead is the recovery above: the document's canonical bytes
are intact, it is still saveable, and closing and reopening it starts a fresh
`DocId` at zero.

**So the two corrections answer each other, and that is the load-bearing
consequence rather than a tidy coincidence.** Recovery was written up as a
convenience — the reason refusing beats closing the record. Admitting the
innocent case makes it a **requirement**: without it, a document that caused
nothing would be permanently refused engine work for someone else's input.

Recorded rather than quietly reworded, because this is AAAA-8's shape in a
decision written the same day — a claim recorded more strongly than its mechanism
supported, which **no sweep would ever have found**, since nothing about it was
going to change. The tell was available at the moment of writing and was not
reached: a two-clause sentence whose second clause was doing the reassuring and
was not entailed by the first.

### Correction, 2026-08-25 — "a poisoned document is still saveable" is WITHDRAWN, and it collided with invariant 18 (finding DDDD-18)

9a justified *refusing beats closing* with one sentence, above: *"A poisoned
document is still **saveable**: main holds the canonical bytes and never parses
them — which is §9.17's own stated premise for main's budget."* The DDDD-17
correction repeated it. **It is false, and the premise it cites is what makes it
false.**

Invariant 17 is *main holds canonical bytes and **never parses***. A save is a
parse-and-write — §4 chooses incremental-append or full-rewrite-with-object-GC,
and both walk the xref — so **a save is engine work**, and a poisoned document
has no session. What main can do unaided is write the **last-saved bytes** back
out, which is a copy of the original rather than the user's work.

**The user's work is the command log, and it cannot be applied either.**
Invariant 22 requires that no mutation exist only on the handle: it lives as
intent to be re-executed, or as a recorded effect to be re-applied. Both are
engine work. So for a poisoned document the edits can be neither applied nor
saved.

**And the recovery adopted in the DDDD-16 correction destroys them.**
Close-and-reopen drops the record, and the log's lifetime *is* the record's — so
the recovery is 9a's own rejected alternative, *"discards intact canonical bytes
and an intact command log"*, with the user's hand on it instead of the app's.
That correction is therefore correct about the **count** and wrong to present
close-and-reopen as sufficient recovery whenever unsaved work exists.

**The collision is with invariant 18**, in its words: *"A failed save never loses
work. … a save failure is answered by killing the host, restarting, reopening
from the last-saved bytes, replaying the log … never by a dialog whose only
option discards their edits."* §3 above already states that failed-save recovery
is kill-and-restart — *one route, reached three ways* — and 9a bounds that route
at 2 per document. So the document whose **save** kills the host twice is the
deterministic case the bound is written for, and it is exactly the document L18's
mandated recovery is then refused.

#### The decision survives; its stated reason does not

*Refusing beats closing* is still right, and the reason is now the one that is
actually true: **refusing STRANDS the work, closing DESTROYS it.** Refusing keeps
the record, the log and the canonical bytes in main, intact and unappliable *for
now*, which leaves every later resolution reachable. Closing forecloses all of
them. Stranded strictly dominates destroyed, and that argument needs no claim
about saving at all.

This is recorded rather than reworded because a decision whose stated premise has
been withdrawn is a check leaving: the conclusion happened to survive, and
nothing about re-deriving it was guaranteed to reach the same answer.

#### What is NOT decided here, and why it is not yet owed

The prior question — *what happens to work that exists only as a command log when
the engine is permanently refused for that document* — is **invariant 18's, not
the supervisor's**, and settling it is a **B4 amendment**.

It is not taken now, and the reason is measured rather than preferred:

- **There is no save pipeline.** `documentService.ts` states it in its own words
  — `markSaved` "deliberately keeps no token. Its writer of record is the save
  pipeline, which does not exist" — and `packages/contract` declares exactly two
  channels, `app.info` and `document.execute`, neither of which saves. L18's
  subject cannot be violated by code that does not exist, and it cannot be
  satisfied either.
- **The leading candidate's premise cannot be tested yet.** Letting the log
  outlive the record, so a reopen replays it against the fresh `DocId`, is the
  only candidate that leaves L18 intact, and `commandLog.ts` names `DocId`
  nowhere, so the log is not identity-bound. But whether a **checkpoint** replays
  against a freshly opened document is the thing to measure, and there is no
  whole-log replay path to measure it with: `commandBus` replays one entry for
  redo and nothing replays a log into a fresh session.
- **A fact that is true today and must not be mistaken for a decision:** every
  command declares `replay: 'reapply-intent'`, and `'stored-effect'` is a
  compile-time trigger with no user. So checkpoint replay is not on the replay
  path *at all* right now, which makes that candidate look cheaper than it will
  be. That is exactly the shape that needs an expiry rather than a decision taken
  against it.

So this is carried as an **expiring claim on `docs/FEATURES.md` row 284**, with
the trigger written into the body — the amendment is owed **before the save
pipeline**, not before the supervisor. A symbol scan cannot see an event, which
is why it is on a row and not in the advisory register.

> **Correction, 2026-08-29 — the trigger FIRED and the amendment did not happen
> (findings BBBBB-1 and BBBBB-2).** Both halves of the paragraph above turned out
> wrong in ways worth separating.
>
> **The row number is not the row.** The claim is on the row about the engine
> host's failure handling, not on the composition root's. `docs/FEATURES.md`
> grows by **inserting** rows, and three landed above this one on 2026-08-28
> alone — open, save, undo — so every ordinal below them moved. A reference by
> row number into a document that inserts rows is UU-1's shape with no link to
> check: nothing resolves, so nothing can be reported, and the number still names
> a real row that says something else. **Cite the row by its subject.**
> Renumbering here would only move again.
>
> **And the trigger fired unread.** The save pipeline landed 2026-08-28/29 and
> this amendment was not taken first, which is the ordering B4 exists to enforce.
> The claim was parked correctly — an event cannot be seen by a symbol scan, so a
> row is right — but **a row is read by whoever opens that row**, and nothing
> about writing `savePipeline.ts` opens it. It was found afterwards, by a
> cross-document prose sweep aimed at a different question.
>
> What that costs is stated precisely, because the deferral had two reasons and
> only one expired. Reason 1 — *there is no save pipeline, so L18 can be neither
> violated nor satisfied* — is now **false**. Reason 2 — the leading candidate's
> premise cannot be tested without a whole-log replay path — is **still true**.
> So the amendment is owed and its content is not thereby decided, and the three
> candidates below stand as they were.

> **Correction, 2026-08-29 (later the same day) — the amendment is TAKEN, and it
> takes none of the candidates.** `docs/ARCHITECTURE.md`'s amendment log carries
> it and invariant 18 now states it. The shape is the one this passage argued
> for without naming: the invariant splits into a **property** that binds today
> and a **mechanism** that is deferred, rather than the whole invariant waiting
> on the mechanism. Reason 2 above is still true, so no candidate is chosen —
> and candidate 1 is now excluded rather than merely unchosen, on the DDDD-19
> correction's own grounds.
>
> **What changed about the deferral is where its trigger points.** This passage
> parked the claim on a row and was right to; the correction above found that a
> row is read by whoever opens that row, which is nobody at the moment it fires.
> The amendment's two triggers therefore name **code sites** —
> `CheckpointRestoreNotBuiltError` in `packages/kernel/src/commandBus.ts`, and a
> `document.close` appearing in `packages/contract/src/channels.ts` — so the
> reader who fires a trigger is the one already editing the file.
>
> And the second trigger is a reason nothing above states: **there is no
> `document.close` channel**, so nothing in the shipped application can drop a
> record, so the loss path has no caller. That was carrying the deferral's weight
> unwritten the whole time — Reason 1 expired and this one did not, and had it
> been stated, the trigger that fired on 2026-08-28 would have been visibly
> partial rather than apparently spent.

> **Correction, 2026-09-01 — *"the loss path has no caller"* was one route
> stated as all of them, and the other route is decided in THIS document.**
> The paragraph above congratulates itself on finally writing down the reason
> that had been carrying the deferral's weight unwritten. The reason it wrote
> down is true of `document.close` and false of the application: **Decision 9c
> rebuilds a dead host's sessions**, `onEngineHostEnded` queues that rebuild in
> each surviving document's lane, and `docs/ARCHITECTURE.md` §2 — corrected the
> same day as this note — records that **nothing replays the command log onto a
> rebuilt session**. So a host death loses every command since the last save,
> by a caller this ADR wrote, while the deferral rested on there being none.
>
> **The shape is the one this ADR keeps paying for, one turn further on.** The
> 2026-08-29 note found a trigger that was *visibly partial rather than
> apparently spent*; this one finds that its replacement was partial in the same
> way, and along the same axis — a claim about the whole application, checked
> against one of its routes. Proving that an effect cannot travel by one route
> is not proving it cannot travel.
>
> **What is unchanged:** no candidate is chosen, and Reason 2 — the leading
> candidate's premise needs a whole-log replay path — is why. What is withdrawn
> is the comfort, not the deferral. The exposure is live, bounded to a host
> death, and has **no refusal available to it**, because `DocumentService.recycle`
> may refuse a log-carrying document only by virtue of recycling being optional
> and a dead host must be rebuilt for. `docs/ARCHITECTURE.md`'s amendment log
> and `docs/FEATURES.md`'s watching row carry the same correction.

### Correction, 2026-08-25 — candidate 1 is the candidate with the LARGEST KNOWN COST, not the leading one (finding DDDD-19)

The correction above called *letting the log outlive the record* "the only
candidate that leaves L18 intact". That is literally true and it reads as a
recommendation. **Three collisions were not noted, and all three are with
decisions already recorded in this repository.**

**1. It is resurrection, and ADR-0009 removed resurrection by CONSTRUCTION
rather than by discipline.** That ADR's own words, deciding where the log lives:
*"no map, so no get-or-create and no resurrection; the log's lifetime is the
record's, dropped on close **by construction** rather than by discipline"* —
reached because a `Map<DocId, …>` *"mints a bus for a closed `DocId` and runs it
against a torn-down document"*. For a log to survive a close and re-attach on
reopen, something must hold it in the interval, keyed by something outliving both
records. **That is the map, and it is the get-or-create.** The row previously
said this "changes ADR-0009's rule that the log's lifetime is the record's" —
understated: it is not a rule being amended, it is a construction being rebuilt
into the shape ADR-0009 chose it to prevent, and *"a whole class of lifetime bug
has nowhere to live"* stops being true the day it exists.

**2. That key is the one the DDDD-16 correction said did not exist.** DDDD-16
argued that *never, for the life of the process* is **unrepresentable** (B5)
because it has no key to live on. Candidate 1 mints exactly that key — and a
carry-over identity that can hold a log can hold a poison count. **So the
unrepresentability is contingent on candidate 1 not being taken**, which is not
how it is recorded above or on the row: it is recorded as settled.

**3. The automatic replay is 9a's rejected "try again", made automatic, and it
restores the loop.** Traced: rotate → death (1) → rotate → death (2) → poisoned →
close → reopen at a fresh `DocId`, count 0, log replayed → **the suspect intent
reaches a fresh contained host**. Two deaths per cycle instead of one, and still
unbounded.

Stated precisely, because the precise version is the one that transfers: the
reopen *is* a user act, but it is **not a retry decision** — the replay rides on
it. 9a rejected the one-click retry for *"making the second attempt cheaper than
the first, which is the wrong direction for a bound whose premise is that a host
death may be a compromise signal"*. Candidate 1 makes it free **and** removes the
human from the decision, which is further in that direction rather than less.

**Recorded, not re-decided.** Candidate 1 is not dead — something that recovers
stranded work may still be built on it — but only with a mechanism that stops the
replay being automatic and unbounded, and **that mechanism is the expensive part
nobody has costed.** It is carried from here as the candidate with the largest
known cost.

#### A fourth candidate, named only so this does not read as a two-horse race

**Bound per `(DocId, command kind)` rather than per `DocId`.** A document whose
`rotatePages` kills the host is refused *that*, keeps every other operation, and
a save stays reachable — so L18 survives with nothing resurrected.

**Not analysed, and it may fail immediately.** It plainly degrades to the current
behaviour when the choke is in `open(image)` itself, since then everything dies.
9a chose the document as the unit on the argument that *"the input the host chokes
on is that document's bytes"*, which is right for the **open** path and
**assumed** for the command path. Worth one paragraph when this is actually
taken; not owed now, and recorded here so the absence of a fourth option is not
mistaken for its having been considered.

#### The timing ruling holds, and it has ONE dependency that must travel with it

The amendment is owed before the save pipeline rather than before the supervisor,
and the test that settles it is not *can work be stranded before a save exists*
but **does the supervisor's SHAPE depend on the answer**. Taken one candidate at
a time: letting the log outlive the record changes `DocumentService`'s record
teardown; amending L18 changes prose; **only *let a save through the poison*
changes the supervisor**, because it would have to tell a save from a command —
and that is the candidate both seats rejected.

**So this ruling holds only while candidate 3 stays rejected.** That rejection is
an argument, not a measurement. If it is ever revisited, the supervisor is what
changes, and by then it will be built. The dependency is written onto row 284
beside the trigger, because a timing call whose condition lives only in a
correction is a condition nobody re-reads.

#### The expiry trigger carried one date for two facts that expire on different days

Row 284 named **the save pipeline**. That is right for reason 1 — L18's subject
does not exist. It is wrong for reason 2: *the candidate's premise cannot be
tested, because no whole-log replay path exists* expires at **checkpoint
restore**, which is separately owed and already named. `commandBus.ts` spells it
out at `CheckpointRestoreNotBuiltError`: §4's answer, *restore the nearest
checkpoint and replay forward*, **"means opening a new session from those
bytes"** — which is precisely the machinery candidate 1 needs, and it may well
land first.

As written, if checkpoint restore landed first, reason 2 would become false and
**nothing would fire**. The trigger is therefore **whichever of the save pipeline
or checkpoint restore lands first**. Both are nameable today, which is what makes
it a check rather than a note.

### Addition, 2026-08-25 — Decision 7's verb split needs TWO DIRECTORIES, measured

Decision 7 asks to *"split the grants by verb: **read** on the snapshot,
**modify** only on the output directory"*, and it reads as though both could sit
inside the one handed area the spike already grants. **They cannot, and this was
measured rather than reasoned about**, because the reasoning and the reading are
the same sentence right up until they are not.

Read on this machine, 2026-08-25, with `icacls` on a throwaway directory, using
`ALL APPLICATION PACKAGES` (`S-1-15-2-1`) as a stand-in for a container SID —
every AppContainer is a member of it, which is the same membership P1 rests on.

Grant modify on the directory, and an existing file inside it gains the ACE by
inheritance:

```
icacls . /grant "*S-1-15-2-1:(OI)(CI)(M)"

snapshot.bin APPLICATION PACKAGE AUTHORITY\ALL APPLICATION PACKAGES:(I)(M)
```

Then grant read explicitly on the file, intending to restrict it:

```
icacls snapshot.bin /grant "*S-1-15-2-1:(R)"

snapshot.bin APPLICATION PACKAGE AUTHORITY\ALL APPLICATION PACKAGES:(R)
             APPLICATION PACKAGE AUTHORITY\ALL APPLICATION PACKAGES:(I)(M)
```

**Two allow ACEs for the same SID, and an access check unions them.** The
explicit `(R)` restricts nothing; the inherited `(M)` still grants write. So a
snapshot placed inside a modify-granted directory is writable by the contained
host **however carefully it is granted read**, and an instrument that measured
the grant without measuring the write would report the split as working.

Both grants were revoked and the directory removed; the file's ACL was re-read
after the revoke and carries neither ACE.

**What follows for the candidate.** The snapshot and the output directory must be
**separate directories**, each with one grant — not one handed area with a
per-file exception. The alternative is a **deny** ACE, which is evaluated ahead
of allows and would work; it is not adopted here and would be its own decision,
because a deny ACE on the boundary between this app and a hostile host is a
mechanism whose failure modes nobody in this repository has costed.

Recorded against Decision 7 rather than inside the instrument that will measure
the rest, because it constrains the **candidate's shape** and is true whether or
not that instrument is ever built.

### Measurement, 2026-08-25 — the verb split HOLDS on a real LowBox token

Decision 7 said *how an image actually reaches the host* is mechanism and
**"wants a measurement… not decided here, and deliberately not chosen from an
armchair"**, and named the candidate to test first. The grant half of that
candidate is now measured, in `lowboxSpike.mjs`, which `proof:hostcontainment`
runs — so these are gating rows rather than research output.

Four rows, on the two-directory layout the addition above forced, read on this
machine 2026-08-25:

| row | contained | uncontained |
|---|---|---|
| the snapshot is READABLE | allowed | allowed |
| the snapshot is NOT WRITABLE | **refused** | allowed |
| the output directory IS writable | allowed | allowed |
| CONTROL: same path, R against M | **allowed** | allowed |

**So the split works: a contained host can be given a document it may read and
cannot alter, beside a directory it may write.** That is the property the
candidate needs, and it was the one genuinely open question about whether the
candidate is buildable at all.

Four things make the reading worth something, and each is a rule this repository
has paid for:

- **The refusal is separable from impossibility.** The uncontained cell writes
  the *same directory* successfully, so the input is one an absent containment
  would let through.
- **Both directions are measured.** A set that only asked whether the write is
  refused would be NNN-1's shape, and a grant that silently allowed modify
  everywhere would satisfy all of it. The reads and the permitted write are what
  give the refusal meaning.
- **The instrument is resolution-tested on every run** (item 4a). The last row is
  the same cell, the same directory and the same call as the refusal, with the
  grant moved from `R` to `M` and nothing else changed. It flips. Mutated by
  re-granting `R` instead, that row goes red **alone** — so it separates *the
  instrument can see a grant* from every other verdict in the file.
- **The read probe compares a byte count** against the length written, so a
  partial or empty read is an error rather than a success.

**What is NOT measured, and must not be read as included:** the cost half. The
candidate is *main writes its canonical image to a handed path once per version*,
and nothing here has written an image, timed one, or shown that doing it per
version is affordable. This says the grants can be shaped as Decision 7 wants;
it says nothing about what shaping them that way costs.

#### Addition, same day — the ENGINE opens a document it cannot write

The four rows above were `fs.readFileSync` on a 4097-byte blob: they prove
**Node** can read those bytes and say nothing about the consumer the candidate
exists for. A native library that opened read-write, or wanted a lock or a
temp beside the file, would have failed while every byte probe still reported the
split working — a green check measuring something other than what it claims.

A fifth row closes it: `mz_open` through the shim against a real PDF in the
read-only snapshot directory. **Contained: allowed.** Its pair is the existing
`openDocument` probe, which opens the same fixture from the **modify-granted**
handed directory — so the two differ in the grant and nothing else.

Mutated by pointing it at a file that is not there, the row goes red, so
*allowed on both sides* is not a verdict this probe returns regardless.

#### And the "cost half" above is the wrong thing to measure next

Recorded because the sentence above invites it. **There is no time budget in this
repository to measure against** — the Stage 0 performance gate is *peak RSS <
1.5× file size* (ADR-0007) and is about memory. Decision 7 says of this candidate
in its own words: *"Its argument is not performance. It keeps main the single
source of truth."*

So a timing here would be a number with no decision attached, which is the
instrument-that-gates-nothing shape §6 warns about. What *would* be decision-
relevant is a **memory** reading — writing an image per version is a byte cost in
a process whose budget is machine-read and enforced on every push — and that is
a different measurement from the one the phrase "cost half" suggests.

#### Addition, same day — the table above is THREE machines, not one

The rows were first read here, and the paragraph above says so. They have since
run **elsewhere**: `lowboxSpike.mjs` is a step on two Windows jobs — `shim`
(`windows-latest`) and the `windows-2022` job — both invoked
`--require-containment`, and the board is green at the commit that added them.

Stated because *"read on this machine"* and *"read on three Windows builds"* are
different claims and the first is what was written. What CI adds is the
**verdicts**, not figures: a job's log is not readable without owner
authentication, so its contribution is that every row passed there, which is
exactly the confirmation a containment verdict needs and is not a second
measurement of anything numeric.

It matters most for the refusal. A write refused on one machine could be that
machine's ACL state; refused on three, under a container each job creates for
itself, is the mechanism.

#### Correction, 2026-08-26 — the cost retraction took a clause that was not part of it (finding DDDD-24)

The paragraph headed **"What is NOT measured … the cost half"** carries two
claims in one sentence, and the section above retracted only one of them.

**Withdrawn:** *timed one*, and *affordable* as a frame. There is no time budget
in this repository to measure against, and "affordable" entered through a
paraphrase of Decision 7 rather than from Decision 7.

**Standing, and now the only unmeasured thing left in this candidate:**
*nothing here has written an image.* That clause is not part of the cost frame.
It states that the entire **write half** of the candidate — *main writes its
canonical image to a handed path once per version* — is unmeasured, which is
still exactly true.

The shape is audit item 7's compound claim in the direction that hides best. A
reader meets a paragraph headed *the cost half*, then a section saying the cost
half is the wrong measurement, and reasonably concludes the paragraph is spent —
so the clause that must survive is the one no heading points at. It is not
bookkeeping either, because Decision 7's own third supporting argument puts a
named risk on exactly that half: *"ADR-0007's kill-and-restart re-reads a path.
Re-transmitting hundreds of megabytes from a main process already near its
ceiling is the worst possible moment to do the most expensive thing."*

**Which half each row covers, so the split is visible without re-deriving it:**

| row | what it covers |
|---|---|
| the snapshot is READABLE | consumption — Node reads the handed bytes |
| the snapshot is NOT WRITABLE | consumption — the read-only grant holds |
| the output directory IS writable | consumption — the *host's own report*, which is not main's image |
| CONTROL: same path, R against M | the instrument, not the candidate |
| the ENGINE opens a document it cannot write | consumption, at the real consumer |

**Production has no row, and no row above is a step towards one.** Four measure
what a contained host can do with an image it was handed; the fifth measures
whether the instrument can see a grant.

#### The fifth row's parse boundary is chosen, not assumed

`mz_open` followed by `mz_page_count` is a **real parse** — the trailer, the
xref, the catalog and the page tree all resolve — so the lock, temp-file and
open-read-write failure modes a native library could have are crossed, which is
what that row exists to cross. A **render** would additionally touch content
streams and font loading.

That probe is not owed. The failure modes it could add are not ones a read-only
directory plausibly changes, and the candidate's viability question is answered
without it. Recorded so the boundary is a choice rather than an omission.

#### The memory reading is well-formed, unowed today, and needs NO new instrument

The section above named a **memory** reading as the decision-relevant one. Both
halves of that are now settled, and neither produces work today.

**It needs no instrument, because one already owns the question.**
`scripts/perf/budgetGate.mjs` measures main through the real service —
`{ role: 'main-service', budget: 'main', script: roleMainService.mjs }` — and it
is enforced rather than merely present: `perfBudget.proof.mjs` is an
unconditional step of the `shim` job in `ci.yml`, which runs on every push to
`main`. A second memory instrument for the snapshot write would be a second
opinion about a question an enforced gate already answers (B3a), and this
repository has paid for that three times in one day.

**The decision a reading would change is nameable now**, which is what makes the
measurement well-formed rather than a number looking for a use. Read from
`npm run perf:gate` on this machine, 2026-08-26:

| role | image-heavy (199.4 MB) | object-dense (25.1 MB) | limit |
|---|---|---|---|
| `main` | 1.00× | 0.99× | 1.5× |
| `main-service` | 1.01× | 1.02× | 1.5× |

So the headroom is just under **0.5× of file size**, and the ratio is
`(peak − baseline) ÷ file bytes`, which makes the arithmetic exact rather than
estimated: **a second full copy adds 1.00× by definition.** An implementation
that streams the held buffer to a handed path retains one copy and passes at
~1.0×; anything that concatenates, clones or re-serialises on the way out
retains two and breaches at ~2.0×. Those are the two values a reading would
decide between.

**What is owed is COVERAGE, not an instrument, and its trigger is an event.**
`roleMainService.mjs` cannot exercise a snapshot write because no snapshot write
exists, so today the gate's green means *main holding one copy is within
budget* — not *main writing a copy is*. The day a snapshot write lands, that
role's scenario must include it, or the gate stays structurally blind to the one
operation Decision 7's third argument warns about while continuing to report
green: audit item 4's *branch nothing arrives at*, in the instrument this
decision would lean on. Carried on `docs/FEATURES.md` with the trigger in the
body, and deliberately **not** in `docs/security/engine-advisories.json` — a
symbol scan cannot see an event, and this expires on one.

### Correction, 2026-08-27 — a session is created at OPEN, and 9a's trigger sentence stops describing what the counter counts (finding PPPP/9c)

9c placed the rebuild in each document's lane at *death* time and said nothing
about where a session first comes from. `engineSessions.ts:252` has recorded the
consequence since it was written: *"Nothing creates a session at open, so `size`
counts documents this supervisor has never heard of"*, which is why 9c's own 4c
anchor could not hold.

**The requirement.** `document.open` succeeds without waiting on a host and
enters that document's lane with an entry that creates its session — the same
eager, lane-entered shape as the death path, for the same three reasons 9c gives.

**The property this must produce: an open document is either sessioned or
poisoned, and never neither.** Without it a failed creation leaves the document
open, sessionless and healthy, and the next command answers `MissingSessionError`
→ `internal` — 9c's rejected on-demand rebuild arriving through the back door,
and what a development checkout hits on every open until ADR-0027's provisioning
grant lands.

**`N = 1` was considered and is rejected, by 9a's own table.** Poisoning on the
first failed creation is `N = 1` for that cause, and 9a rejects `N = 1` because
it *"cannot separate a host killed for a transient reason — a job limit, an OS
decision — from one the document kills every time"* — which is exactly what an
open-time host-creation failure is. Under the DDDD-16 correction the poison then
lives for the record's whole lifetime, so one transient failure would disable
that document until close-and-reopen while its neighbours opened normally.

**So the bound is unchanged at 2, and the creation entry retries in the lane.**
Nothing new is declared: `POISON_AT`, `poisoned()`, `hold`'s refusal and
`releaseOnClose` are untouched. This is **not** 9a's rejected *"try again"* nor
DDDD-19's candidate 1 — both reset or bypass the bound, which is why DDDD-19
calls the latter the loop restored; this one *consumes* the bound, so a document
whose bytes kill the host at open costs two deaths and is then poisoned.

**The entry is minted at OPEN, and `recordFailure` is not widened.**
`recordFailure` skips a document with no entry (`if (entry === undefined)
continue;`), and a document whose open-time creation failed has never been
through `hold`. Widening that method would give a counter a second job and put
entry-existence in two places (B3a). Minting at open is instead the missing half
of a property this file already asserts in the present tense at `:411` — *"This
is what makes the entry's lifetime the record's"* — of which only the closing
half, `releaseOnClose`, was implemented. FFFF-1 is the precedent: the same
sentence, the same file, and the fix was a registration rather than a caller.

**The anchor's evaluation point, which 9c left implicit for this path.** *Open
minus poisoned equals sessions held* is false in the window between the entry
being queued and it settling. 9c evaluates it after the rebuild pass; the open
path's equivalent is **after the open-time entry settles — held or poisoned**. At
every point a command can observe the document it is resolved, by 9c's own
ordering argument, so the window is unobservable rather than tolerated.

## Decision 10 — command execution goes THROUGH the writer, and the specs stay the one declaration site (decided 2026-08-26)

### The blocker, as a mechanism

`rotatePages.ts` imports `mupdf` and calls `withDocument(session, work)`, whose
`work` is `(document: mupdf.PDFDocument) => T` — **synchronous**, over a live
native handle. `commandBus.ts` calls `spec.capture(session, …)` and
`spec.apply(session, …)` directly, in main. So the moment the session lives in
the host, those two calls have nothing to run against, and a synchronous
callback holding a native handle cannot be made an RPC.

That is why there was no "remote `EngineWriter`" to build: `EngineWriter` is
`open`/`serialise`/`close`, and the piece that actually blocks is the pair of
calls the *bus* makes.

### The decision

**Execution goes through the writer; `commandSpecs.ts` stays the single place a
command's `apply`, `capture` and `invert` are declared.**

The bus stops calling the spec's functions itself and asks the registered writer
to run them. The in-process adapter's implementation is a lookup in
`declaredSpecs` and a direct call. A remote adapter sends the command — intent
only — and the **host's** in-process adapter performs that same lookup against
its own live session. `packages/kernel` is what the host body runs, so this is
one implementation per command executed in one place, not a second opinion about
what `rotatePages` means (B3a).

What this preserves, deliberately:

- **ADR-0009 §4's one code path stays in main.** The bus still captures before
  it applies and still holds the only `Checkpoint` mint. Nothing about *when* a
  checkpoint is taken moves.
- **ADR-0009 §6 stays true.** A spec's `apply` is still bound to the session
  type of its declared writer; the adapter is where that binding is consumed,
  not where it is declared.
- **`ARCHITECTURE.md` §2 is unchanged.** `CommandBus` stays in main and the host
  still holds MuPDF behind the shim.

**The shape question the implementation must satisfy, stated rather than
assumed:** `Apply<W, K>` is conditional on the writer's shape — a byte-image
writer returns bytes where a live-session writer returns `void` — and
`EngineWriter<TSession>` is generic over the session type alone. Expressing that
asymmetry on the writer is the part that has to compile, and the seam already
has the control for it: `contract.proof.mjs`'s type-level fixture builds a
byte-image writer with no type assertion in it. If that fixture needs an
assertion, the type does not express the shape, and per `engineSeam.ts` that is
the finding rather than an obstacle to route around.

### `open` and `serialise` exchange FILES; only the handle crosses the pipe

The objection that killed a first reading of this decision — *the seam you would
make remote is made of the two operations that cannot cross* — is true of
`open(image: ByteImage)` and `serialise(): Promise<ByteImage>` **over the
pipe**, and not true of them over the route measured above.

- `open` receives the snapshot from the **read-only** handed directory. The
  fifth row measured `mz_open` plus `mz_page_count` succeeding there.
- `serialise` writes into the **modify-granted** output directory. The third row
  measured that the host can write there.
- What crosses the pipe is the **handle** — which is exactly what Decision 7
  says crosses: *"Intent and handles cross. Document images do not."*

This is not a new mechanism. It is the one measured on three machines, and it is
the candidate Decision 7 named to test first. **The blocker and the thing that
clears it are the same measurement.**

### Correction, in the same breath — "per terminal command" IS per operation

A first statement of this decision said the byte crossing is `serialise` for a
checkpoint, *"which is per terminal command rather than per operation"*.

That is wrong, and the rule says so with no rarity clause: invariant 11 is
*"Cross-process payload size never scales with document size per operation."* A
checkpoint is taken per operation — a rarer operation, still an operation — so
a checkpoint over the pipe breaches L11 and Decision 7 both. Through the output
directory it breaches neither, because nothing crosses.

Recorded because the reasoning was a rarity argument dressed as a bound, and a
bound that holds only while a case stays rare is the shape that fails the day it
stops being rare.

### 10a. The prior-state payload is bounded, required and undefaulted

Under this decision every `capture` returns `CommandPrior[K]` **across the
pipe**. For `rotatePages` that is prior rotations — kilobytes, and nothing about
it scales with the document. Nothing states that it must stay that way, and a
command whose prior state is a page's content stream or a form's full field set
breaks L11 *per operation* with no check firing.

So the payload carries a bound shaped like `ENGINE_HOST_FRAME_MAX_BYTES`:
**required, undefaulted, and widened only at a named call site**, for the reason
Decision 7 already gives for the frame maximum — widening is then a visible act
rather than a constant somebody edits.

**The breach needs no new failure path, which is the argument that it is the
right bound rather than a convenient one.** `CaptureResult<T>` is already
`{ captured: true; prior: T } | { captured: false; reason: string }`, and the bus
already answers a `captured: false` by taking a checkpoint and applying anyway
(ADR-0009's 2026-08-19 decision that invertibility is determined per entry). A
capture whose prior state exceeds the bound is therefore reported as *cannot be
recorded*, and the command becomes a terminal entry with a checkpoint — which is
the correct outcome and was already implemented.

### 10b. The host owns session identity; main holds an opaque handle

`WriterSession[W]` for a remote writer is a handle the **host** mints and holds.
Main never holds the native session and never holds anything it could dereference.

Stated because Decision 7's *handles cross* is the clause that makes this
decision legal at all, and because leaving it implicit invites the opposite
reading — a main-side session object with the host holding a mirror, which is
two writers of one identity (B3).

The brand `engineSeam.ts` already puts on `MupdfSession` does the same job on
both sides: fabrication stays a compile error, and the adapter's `WeakMap`
covers the case a brand cannot — a genuinely-minted session that has been closed.

### Rejected, with the mechanism rather than a citation

| candidate | why not |
|---|---|
| **The specs execute in the host and main's bus stops calling them.** | ADR-0009 §4: *"the checkpoint is taken by the bus before `apply`, in one code path, never by a handler."* Specs host-side with the bus no longer calling them reproduces that one code path across a process boundary, while the log it records into stays in main. Splitting it is precisely what that sentence forbids. |
| **The bus moves into the host.** | ADR-0009 made `CommandBus` **stateless and application-wide** and put the log on the document's record in main, specifically so a per-document bus would not need a `Map<DocId, bus>`. Moving the bus into the host either takes the log with it — and **invariant 18 requires the log to survive a host crash**, so that breaks outright — or separates the bus from the ordering ADR-0009 deliberately unified. It fails on an invariant, not on a topology diagram. |
| **Every command gains a second, remote `apply`.** | Two implementations of what `rotatePages` means, agreeing most of the time. B3a's exact shape, and the one this decision exists to avoid. |

### This is NOT a B4 amendment, and that was checked rather than assumed

B4 amends `docs/ARCHITECTURE.md`, so an amendment commit is owed only if a
sentence there becomes false. Swept, 2026-08-26: **none does.**

- §2's topology block keeps `CommandBus` in main — unchanged by 10.
- §2's *"`DocumentService` owns … the command log and checkpoints"* — unchanged;
  a checkpoint arriving as a file main reads is still a checkpoint main holds.
- Invariant 11 — satisfied by 10a and by the file route, not strained by them.
- Invariant 17's *`main` … never parses* — main writes bytes it already holds
  and reads bytes back. Neither is a parse.
- §3's *"a **held document handle**"* — still held; 10b says by whom.

So this is an ADR plus a contract and seam change, and an amendment commit that
edits nothing would be a ceremony asserting a change where none happened.

**The sweep did find two sentences that were ALREADY false**, from ADR-0022
rather than from this decision — §3 and invariant 20 both still said the engines
live in *utility processes*, which §2 of the same document denies. Corrected in
their own commit, and recorded here because the finding belongs to the sweep this
decision required rather than to this decision.

### Note, 2026-08-26 — the blocker above is in the PAST TENSE now (finding DDDD-26)

*"The blocker, as a mechanism"* says `commandBus.ts` **calls**
`spec.capture(session, …)` and `spec.apply(session, …)` directly. That was true
when it was written and stopped being true one commit later: the bus now calls
`writer.capture`, `writer.apply` and `writer.invert` at all four call sites.

Appended rather than edited, because that sentence is the evidence for why this
decision was taken and rewriting it would destroy the record. Noted because the
heading reads as historical **to its author** and as current to a reader who
lands on it — item 7's own warning about the paragraph a reader treats as the
contract, arriving in the section that argued for the change.

The build is `commandSpecs.ts`'s `CommandExecution<W>` and `RegisteredWriter<W>`,
`localMupdfExecution` beside them, and `localEngine.ts` assembling the local
writer downstream of both — a third file because
`mupdfWriter → commandSpecs → rotatePages → mupdfWriter` is a cycle, so the
execution members cannot hang off `mupdfWriter` however tidy that reads.

### Correction, 2026-08-26 — 10a's bound protects nothing, and once that is said the number derives itself

**10a reads as though its bound is what protects invariant 11. It is not, and
saying so is the whole correction.** `CommandPrior[K]` comes back inside a
`HostResponse`, and `hostProtocol.ts` bounds frames on that pipe **in both
directions** at `ENGINE_HOST_FRAME_MAX_BYTES` = 262,144. Anything larger cannot
cross whatever 10a says. L11's protection is already delivered, by a constant
that was itself derived from a measurement — `LARGEST_INTENT_PAYLOAD_BYTES` at
2.18× headroom, with its derivation written down.

**What 10a's number actually decides is WHERE the degradation happens:** at the
seam, as a graceful `captured: false` and a checkpoint, or at the transport, as
a frame refusal. That is a **fallback-quality choice, not a safety threshold**,
and it has to be said in those words — as written, a later reader treats widening
it as a security decision when the transport caps it regardless.

**And the economics run the opposite way to the question I asked.** I went
looking for a threshold *below which* recording an inverse is acceptable. The
alternative to recording an inverse is a **checkpoint — a whole document image**:

| prior state | what it costs |
|---|---|
| recorded as an inverse | ≤ 256 KiB on the pipe, once |
| refused, so a checkpoint is taken | a full byte image of the document |

Recording is *always* the cheap option, so the bound should be **as large as the
transport permits, not smaller**. Anything less trades a bounded pipe payload for
a whole-document image.

**So it is derived, not chosen:** `ENGINE_HOST_FRAME_MAX_BYTES` minus the
response envelope, **computed at the call site, never a second literal.** That
satisfies both constraints the open question named — it never mentions
`rotatePages`, so it is not fitted to the one command that exists; and it is not
a number nobody agreed to, because it descends from one that was measured. It is
also B3a in `hostProtocol.ts`'s own words about itself: that file calls
`LARGEST_INTENT_PAYLOAD_BYTES` *"the thing the maximum below is derived FROM
rather than a second opinion about it"*, and a prior-state bound written as its
own literal is exactly the second opinion that sentence refuses.

#### The refusal branch is not defensive — it is the ORDINARY outcome at this project's stated extreme

Measured 2026-08-26, encoding a `rotatePages` inverse for a select-all on this
project's stated 20,000-page extreme into the real response envelope
(`{id, body: {ok, value: {captured, prior}}}`, id at its 64-character maximum):

| payload | bytes at 20,000 pages | per page | binds at |
|---|---|---|---|
| prior state, every page's `/Rotate` **absent** | 809,018 | 40.45 | ~6,480 pages |
| prior state, every page **carrying** a rotation | 969,018 | 48.45 | ~5,410 pages |
| *intent*, for comparison | 120,057 | 6.00 | ~43,669 pages |

**The prior state binds seven times sooner than the intent does, and at the
stated extreme it is three to four times the whole frame.** So `captured: false`
on payload grounds is not a branch waiting for a future command with an awkward
inverse — it is what a select-all rotate on a large document does *today*, with
the one command that exists. The fallback is a live path and must be built as
one.

It also sharpens where the cost lands: the cheap option is unavailable exactly
where the expensive one hurts most, since the document whose inverse overflows is
the document whose checkpoint is largest.

#### The encoding question transfers, and this is the sentence that stops it being rediscovered

`hostProtocol.ts` records that a bitmap is ~48× smaller than its JSON and that
under a compact encoding *"the bound stops existing instead of being
renegotiated"*. **That is equally true of a per-page prior state** — 40.45 bytes
a page is JSON field names repeated 20,000 times, and the same observation
applies unchanged. Written here so the next reader meets it as an option already
considered rather than as a new finding.

Not adopted now: the first remote command's prior state is kilobytes, the
fallback is correct rather than merely tolerable, and choosing an encoding is a
decision that wants its own moment (B4) rather than one taken in passing while
wiring a call site.

## Decision 11 — the engine host's channels are declared in `packages/kernel` (decided 2026-08-26)

### The collision, found before a line was written

Decision 10's remote half needs a channel per execution member, and
`engine/capture` **answers with `CommandPrior[K]`**. Declaring that channel needs
a zod schema for prior state, and `packages/contract/src/commands.ts` states, in
its own header, why one cannot live there:

> Inverses are deliberately absent from this file. They stay kernel-only: they
> carry structural prior state the renderer must not see, and a
> renderer-supplied inverse would let the UI dictate undo (§6).

`packages/ui` imports `packages/contract`. So a prior-state schema declared there
is a prior-state schema the renderer can reach — at the one boundary that rule
was written for.

### The decision

**A channel's DEFINITION lives where its schemas may live; the shared thing is
the discipline.** `packages/contract` keeps every renderer-facing channel and
keeps `channel()`, `wrapHandler`, `createClient` and `frame.ts`. The engine
host's channel map is declared in `packages/kernel`, which is where **both**
halves of the host run, and goes through those same primitives.

Nothing about *defined once* weakens: the map is declared once, in one package,
and the renderer cannot reach it by the module graph rather than by discipline
(B5 — `packages/ui` may not import `packages/kernel`, and that is a red build).

`ARCHITECTURE.md` §5's *"defines every channel exactly once"* now reads
*renderer-facing*, because that sentence predates any non-renderer channel and
would otherwise be read as forbidding the only placement the inverse rule
permits.

**This decision travels in the amendment's own commit, not the feature's, and
that is B4 read precisely.** The rule is that the amendment lands *before* the
build and in a commit of its own; the amendment log row cites this ADR by
number, so the reasoning it points at has to exist when the row does. What B4
separates is the architecture change from the feature — and the feature is the
channel map, which is not in this commit.

`BUILD-PROMPT.md` still carries the unqualified sentence at **C5** — *"defines
every channel once (zod schema per params/result)"*. It is the immutable founding
record and is not edited; the amendment log names the superseded clause, which is
the mechanism for exactly this.

### Rejected, with mechanisms

| candidate | why not |
|---|---|
| **Declare the engine channels in `packages/contract` anyway.** | Breaks `commands.ts`' stated rule at the exact boundary it was written for. The renderer would be one import from a schema describing structural prior state — and "the renderer never constructs one" is a discipline where the module graph already offers a compile error. |
| **A `contract`-side factory taking the prior schema as a parameter.** | Preserves §5's sentence by splitting one channel definition across two packages — worse for *defined once* than the thing it protects. It is also an abstraction with a single caller, which B7 refuses. |
| **Send prior state as an opaque blob, validated in kernel after the fact.** | A second validated-boundary discipline beside the first, which is the defect B3a and §5 both name. The point of the discipline is that validation happens once, in the wrapper. |

### What this does NOT decide

Where the *renderer-facing* contract lives, which is unchanged; and whether the
worker protocol's channels follow the same rule — they will face the same
question when they carry a kernel-only type, and the answer here is the reasoning
rather than a precedent to apply without checking.

## Correction, 2026-08-26 — the encoding deferral's first reason was refuted by the table three paragraphs above it (finding DDDD-31)

The deferral under *"the encoding question transfers"* reads:

> Not adopted now: the first remote command's prior state is kilobytes, the
> fallback is correct rather than merely tolerable, and choosing an encoding is
> a decision that wants its own moment (B4) rather than one taken in passing
> while wiring a call site.

**Clause one is WITHDRAWN.** *"The first remote command's prior state is
kilobytes"* is refuted by the measurement three paragraphs above it, in the same
commit: **969,018 bytes** at 20,000 pages, binding at ~5,410. The same section
says so in its own words — *`captured: false` is what a select-all rotate on a
large document does today, with the one command that exists*. The reassuring
clause and the table that kills it were written an hour apart by the same author,
which is this project's standing shape: the sentence that comforts is the one
nobody re-reads.

**Clause two is QUALIFIED, not deleted.** *"The fallback is correct rather than
merely tolerable"* is true **about behaviour** — `captured: false` produces a
terminal entry with a checkpoint, which is ADR-0009's designed answer. What it
does not cover is **where that checkpoint lands**, and this range made that
reachable:

- `CommandLog` has **no cap and no spill** — verified, and `docs/FEATURES.md`
  row 278 already records it: *"checkpoint bytes are already retained,
  unbounded — every terminal entry holds a full byte image and `CommandLog` has
  no cap, so `ARCHITECTURE` §4's 'one document plus a few checkpoints' is a
  budget nothing enforces."*
- `perf:gate` reports `main-service` at **1.01–1.02×** of file size against
  ADR-0007's **1.5×** ceiling, holding the canonical image. A checkpoint is
  another full image. Canonical **plus one checkpoint is ~2.0×** — over budget
  by construction, on precisely the document large enough to make the fallback
  fire.

So the stated reason is no longer *the fallback is fine*. It is **the fallback is
fine given a budget ADR-0009 deferred to the Stage 0 performance gate**, and this
measurement moved that budget from theoretical to reachable with today's only
command. 10a is unaffected — the fallback is still the right shape, and
recording an inverse is still the cheap option. What changed is which unstated
dependency it rests on.

**Clause three survives on its own, and is enough.** Changing the payload shape
reaches this package's schemas and every command's declaration of a page
selection. That is its own unit (B4).

### The arithmetic transfers; the reassurance INVERTS, and that is the finding

`hostProtocol.ts` defers the *intent* encoding on this reason: *"not now, when
the bound sits 2.2× beyond any document that exists."* Run the same arithmetic on
prior state:

| payload | binds at | against the stated 20,000-page extreme |
|---|---|---|
| intent, index list | ~43,669 pages | **2.18×** beyond it — headroom |
| prior state, per page | ~5,410 pages | **0.27×** of it — inside it |

The heading above says *the encoding question transfers*, and it does. **Its
reassurance does not, and a reader who carries one across carries the other.**
Recorded here rather than left to the transfer, because the sentence being
borrowed from is two files away and reads as settled.

### Decision 12, 2026-08-26 — the handed directories are created WITH their DACL, through the Win32 surface

Decision 7 says the host is handed a snapshot it may read and an output
directory it may write. Nothing said how the grant is made, and shipped code
had no way to grant a directory at all — `lowboxSpike.mjs` did it with
`spawnSync('icacls', …)`, which its own header calls a development
accommodation.

**Decided: `CreateDirectoryW` with a `SECURITY_ATTRIBUTES` carrying a
descriptor parsed from SDDL, in a Win32 adapter, from a DACL that lives beside
the pipe's.** Four reasons, in the order they weigh.

**1. Create-with-descriptor has no window; create-then-grant necessarily does.**
`mkdir` followed by `icacls` leaves the directory existing, briefly, with
whatever it inherited — which is not theoretical, because the ACE union
measured on 2026-08-25 is exactly an inherited `M` surviving an explicit `R`.
Whether that window is reachable depends on an ordering argument (is the host
running yet?), and an ordering argument is a thing someone has to keep true.
Passing the descriptor to the create call makes the intermediate state
unrepresentable — B5 over a check.

**2. The DACL is `P`, so inheritance cannot apply at all.** That turns the
failure measured on 2026-08-25 into a state that cannot occur for these two
directories, rather than one the sibling layout has to keep avoiding. The
sibling layout stays and is now belt-and-braces rather than load-bearing.

**3. `spawnSync('icacls', …)` lets a name select the code that establishes a
security boundary.** PATH resolution decides which binary runs. This repository
already refuses that shape in a different domain — a filename may not select a
native library (invariant 23) — and the objection carries over unchanged.

**4. B3a.** `hostPipeDacl` already expresses this application's security
boundaries as SDDL. Expressing the same grants a second way, as `icacls`
argument strings, is a second opinion about what a DACL is. Both now live in
`apps/desktop/src/hostDacl.ts`: one resolver, two callers.

#### Measured 2026-08-26, before the shape was committed to

`koffi` binds `CreateDirectoryW` from the same prototype shape as the
`CreateFileW` already declared in `win32HostSurface.ts`. On this machine, under
a parent carrying an inheritable `(OI)(CI)(M)` for `S-1-15-2-1`:

| directory | created by | `icacls` renders |
|---|---|---|
| control sibling | `fs.mkdirSync` | `(I)(OI)(CI)(M)` |
| snapshot | `CreateDirectoryW`, `D:P(…0x00120089…)` | `(OI)(CI)(R)` |
| output | `CreateDirectoryW`, `D:P(…0x001301BF…)` | `(OI)(CI)(M)` |
| — | `CreateDirectoryW`, `D:P(…0x001200A9…)` | `(RX)`, and unused |

**The control sibling is the load-bearing row.** Without it, *the protected
directory carries no inherited ACE* is indistinguishable from a reader that
cannot see one (audit item 4b) — and the reassuring answer here is an absence,
which is precisely the shape that goes unexamined. The last row is the
resolution test: `R` and `M` render differently, so the reader can separate the
two values whose difference this whole split consists of.

The creating process can still write into the protected read-only directory,
which is required and is not incidental: a protected DACL replaces what the
parent would have given us, so this application's own ACE is the only thing
between the design and a directory nobody can fill.

`0x001200A9` is listed because it is what the obvious mask produces and is a
widening **nothing measured as necessary** — the 2026-08-25 rows read the
contained snapshot successfully on `R`.

#### The layout is FLAT, and that is inherited from the measurement rather than chosen

Both directories are siblings directly under a root that is granted nothing.
That is the shape the four verb-split rows were read against — two `mkdtemp`
siblings under `%TEMP%`, a directory application packages have no ACE on — and
it carries a fact the nested alternative would have depended on silently: the
contained host reads the snapshot with **no grant on any ancestor**, so
traverse above a handed directory is not something this design has to buy.

#### The spike now grants through shipped code, and that is part of this decision rather than follow-up

The four rows above were read against directories `lowboxSpike.mjs` created and
granted itself. Had the shipped path taken a different mechanism, those rows
would have transferred to it **by assumption** — and this repository refused
exactly that transfer once before, deliberately: `hostSurfaceProbe.mjs` exists
so that invariant 25(b) *"is obtained through shipped code rather than through
the spike"*. Same sentence, different property.

So the spike's `scratch` and `snapshotDir` are now created by
`createSessionDirectories`, and it asserts three things per directory before any
cell runs: the container is named at all (the search is not blind), `icacls`
renders **exactly** `(R)` and `(M)` (these rows are continuous with the
2026-08-25 ones only while that holds), and **no `(I)` ACE is present** (the
descriptor's protection took). Read 2026-08-26, `proof:hostcontainment`, 28
cases:

```
creating the handed pair through the SHIPPED factory:
  created R  PROTECTED and FOUND  C:\Users\…\Temp\in-3358-1a03d30c51e
  created M  PROTECTED and FOUND  C:\Users\…\Temp\out-3358-1a03d30c51e
  ok  Decision 7 — the snapshot is READABLE: lowbox allowed, route allowed
  ok  Decision 7 — the snapshot is NOT WRITABLE: lowbox refused, route allowed
  ok  Decision 7 — the ENGINE opens a document it cannot write: lowbox allowed, route allowed
  ok  Decision 7 — the output directory IS writable: lowbox allowed, route allowed
  handed pair removed: snapshot yes, output yes
```

The mask assertion is not decorative — mutating the shipped read mask to
`0x001200A9` and rebuilding turns it red at the right line, naming what it read:

```
… was created by the shipped factory but icacls renders it as
      S-1-15-2-…:(OI)(CI)(RX)
      rather than (R). The rows below are continuous with the 2026-08-25 ones ONLY while these match.
```

#### Correction to §5 — "the five grants are a development accommodation" is now three

That sentence was true when written and is not a claim this addition retracts;
what changed underneath it is the count. Two of the five — the output directory
at `M` and the snapshot at `R` — were the ones corresponding to shipped
behaviour, and they are no longer granted at all, because there is no window in
which those directories exist ungranted. The three that remain are the runtime,
the FFI and the shim: paths under a checkout that this process did not create
and cannot create, which is what made them an accommodation in the first place.

The resolution cell's re-grant also stays on `icacls`, and deliberately: it
exists to do something the shipped path never does — change the right on a
directory that already exists — which is what holds the path constant while
only the grant moves.

#### What this does NOT cover, stated rather than absorbed

A session directory pair is created before its snapshot is written and removed
when the session closes, on every path including a failed open — a snapshot
that outlives its session is a copy of the user's document sitting where the
contained host can read it.

**Nothing sweeps a root left behind by a main process that died without
unwinding.** That is not a line of code someone forgot; it is a decision about
what a second running instance of this application is allowed to delete, and it
is owed on a `docs/FEATURES.md` row rather than assumed here.

> **CORRECTION, 2026-08-31.** Both halves of that paragraph have stopped being
> true, and the second one was never true.
>
> `sweepSessionDirectories` sweeps the root now, from
> `createEngineHostPlatform`, and it can only remove what the layout mints — a
> prefix over a name `sessionDirectoryName` accepts, and directories rather
> than files, because `removeTree` is `rmSync(recursive)` and takes a file as
> readily.
>
> **The decision it was waiting on had already been taken, by code older than
> this paragraph.** `startShell` calls `requestSingleInstanceLock()` and quits
> without one, so there is never a second running instance and the lock's
> holder owns every directory under the root. Reading for the deferral's
> *reason* rather than for its trigger is what found that — a trigger phrased
> as *"expires the first time X can happen"* cannot notice that X can never
> happen.
>
> What the sweep did need was an **ordering** nothing here named:
> `entry.ts` constructed the graph as an argument to `startShell`, so the
> platform was built before the lock and a losing second launch reached this
> code inside the winner's root. `startShell` takes `() => ShellDependencies`
> now. With the old order a sweep here would have deleted the open documents of
> a running instance, which is why the ordering is load-bearing rather than
> tidy.

### Decision 13, 2026-08-26 — `open`, `serialise` and `close`, and only ONE direction may carry a path

Decision 10 split execution from lifecycle and built the first half. This is the
second, and its whole security content is an asymmetry that a first
implementation does not have:

- **main → host may carry a path.** Main created those directories and wrote
  their DACLs, so it is naming something it granted. The string is an
  **address**; the capability is the ACE. A host told a name it was not granted
  reaches nothing, so validating the path a second time here would be a second
  opinion about a question the access check already answers.
- **host → main carries no path, and no component of one.** `serialise` takes
  the output file name in the **request** and answers with a byte count. The
  shape a first implementation reaches for — the host returns the name it
  wrote — would let a compromised host have main open an arbitrary path and
  treat the bytes as the user's document (B5).

The byte count is on the wire for a reason worth stating, because it looks like
belt-and-braces and is not: **a host that wrote nothing and a read that found
nothing produce the same empty buffer**, and only one of those is main's
problem.

**It is a LIVENESS check and not an integrity check, and it cannot be one.** The
host is the thing that produces those bytes, and invariant 25's own premise is
that it may be compromised — so a count it reports about its own output can only
tell us that something happened, never that the right thing did. A host that
wanted to hand back altered bytes would report their length correctly.

Written down because the boundary will otherwise be misread in the direction
that costs something: a later reader who takes the count for validation will
skip whatever the save pipeline actually owes here. Nothing in this decision
validates a document image, and nothing in it claims to.

#### The pair is PER SESSION, and the reason is lifetime rather than isolation

Stated because the obvious reading is wrong and would be believed. There is
**one host per engine** (Decision 9c), not one per document, and every session's
directories are granted to the same container SID — so per-session directories
do **not** isolate one document's snapshot from a host compromised while parsing
another. They cannot; that would need a container per session, which is not this
design.

**How this paragraph came to be written, because the route is the useful part.**
The building seat proposed the opposite — that the pair is really handed at
*host* creation, since a host was assumed to be per document — flagged it as an
assumption rather than acting on it, and checked: §9c says one host per
**engine**. So per-session was right. But the reason it is right was not the one
anybody had given: it is **lifetime**. A host outlives every document that
passes through it, so a pair handed at host creation accumulates a readable copy
of every document the user has opened. Recorded because a correct conclusion
resting on a wrong reason is the shape this project keeps paying for, and here
the check that caught it was a two-minute sweep of the law.

What they buy is that a snapshot's lifetime is the **session's** rather than the
host's. A host outlives every document that passes through it, so a pair handed
at host creation would accumulate a copy of every document the user had opened,
readable by the host, until the app exited.

#### Two failure codes are added, and they exist to protect the supervisor from the document

`open-failed` and `serialise-failed` are the **document's** fault, not the
host's. Left as `internal`, a file that will never parse would reach the
supervisor as evidence that the host is unhealthy, be answered with a rebuild,
and fail the same way on the rebuilt host — which is Decision 9a's runaway with
a hostile input at the centre of it. Distinguishable codes are what let the
supervisor decline to count them.

The detail is **discarded rather than forwarded**: it comes from a native
library parsing a file this design assumes is hostile, and the supervisor acts
on the code.

#### What was got wrong, because the mutation is the interesting part

`close`'s `finally` — the one that removes the directories whether or not the
call succeeded — **survived its own mutation**. The case feeding it overrode the
host's writer to reject, and `wrapHandler` catches anything a handler throws and
answers with a `Result`, so nothing ever rejected and the cleanup ran on the
ordinary path either way.

The real failure has a different shape: a **transport** that has gone — a dead
host, a closed pipe, a call that will never be answered — rejects. That is the
only path between the call and the cleanup. Rewritten to reject there, the
mutation reddens immediately.

A fixture the bug also handles correctly, wearing the name of the property it
did not test. Recorded because the distinction it turns on — *a handler throw is
a Result, a transport failure is a rejection* — is one every later case against
this client will need.

#### The memory gate now covers the operation Decision 7 named as the risk

Decision 7's third supporting argument is that *"re-transmitting hundreds of
megabytes from a main process already near its ceiling is the worst possible
moment to do the most expensive thing"*, and until this range no snapshot write
existed, so `perf:gate` reported green while blind to it.

`roleMain.mjs` now writes the canonical bytes inside the measured window,
holding them across it. Read 2026-08-26 on a 199.4 MB fixture: `main` stays at
**1.00×**, so the hand-off adds no resident copy. Writing `Buffer.from(canonical)`
instead reddens both fixtures at **2.00×** and **1.99×** — the gate can see the
failure it is watching for.

**The service-level version was blocked on a call site and is now measured —
Decision 14 below is what unblocked it.**

### Decision 14, 2026-08-26 — the canonical image leaves through a capability, and nothing receives it

*What hands `record.bytes` to `EngineWriter.open`?* The tempting answer is an
accessor on `DocumentService`, and it is wrong for a reason ADR-0021 already
measured: an accessor hands out a **reference**, and a second copy of the image
in main is 2.00× of file size against a 1.5× ceiling.

**Decided: one method, `writeCanonicalImage(supervisor, docId, destination)`,
guarded by a capability whose only mint is module-private to the supervisor's
module** — the idiom `bumpVersion(writer: CommandWriter)` already establishes.
The service writes; the caller says where. Nothing outside the service ever
holds the bytes, so the second reference is **unrepresentable** rather than
discouraged (B5 over a convention — the same trade `markSaved` records for its
missing token).

#### The B3 split, stated so two owners do not become two writers

| concern | owner |
|---|---|
| the handed pair's lifetime — created, removed on close | the **supervisor** |
| the canonical image, and copying it out | **`DocumentService`** |

Neither writes the other's concern. That is what stops the directory pair
acquiring two owners and the image acquiring two writers.

#### One mechanism, two dependents

The supervisor needs it to put a snapshot where the host can read one. The
`perf:gate` coverage row needs it because `roleMainService.mjs` must drive the
**shipped** call site: reading the document a second time in the harness would
measure the harness's own copy, and inventing a call site would measure
something nothing ships — both being LL-4/JJ-1 one layer along. The instrument
takes the capability; it still never receives the bytes.

**Measured 2026-08-26, through that call site:** `main-service` at **1.00×** on
the 199.4 MB image-heavy fixture and **1.03×** on the object-dense one, with the
service still holding exactly the document after the write. So the snapshot
write adds no resident copy, and that figure is now a measurement of the real
path rather than of a model of it.

#### What this cost on the way, because the gate caught it and no reader would have

The supervisor's module first wrote `import { type DocumentService } from
'@monstera/kernel'`. Under `verbatimModuleSyntax` that elides the **binding**
and keeps the **statement**, emitting `import {} from '@monstera/kernel'` — a
side-effect import of the barrel, which reaches `mupdfWriter.js`, which binds
the native library.

`perf:gate` failed on the **baseline**: 97.6 MB against a 96 MB base limit,
while the *ratio* still passed at 1.04×. So the number that moved was not the
one anybody watches, and the two spellings are indistinguishable in review.
`import type { … }` is erased whole; the baseline returned to 62.8 MB.

This is `proof:kernelload`'s exact subject arriving through a new door — that
proof guards `documentService.js`, and this was a different module. Recorded
rather than treated as a slip, because the same door is open to every module
that wants only types from a barrel.

## Addition, 2026-08-27 — the HOST's end of the pipe IS a Node stream, and §4's measurement says nothing about it

Mechanism inside Decision 4 rather than a new decision: it settles how big the
engine host's entry module has to be, and the answer decides whether
`packages/kernel` acquires a second native boundary.

**The measurement that looks like an answer and is not.** `enginePipeFactory.ts`
records, under *"the server half is NOT a Node stream"*, that a Win32 pipe handle
cannot be handed to node: `_open_osfhandle` in `ucrtbase.dll` yields a descriptor
node's statically linked CRT answers `EBADF` for, and `net.Socket({ fd })` says
`Unsupported fd type: UNKNOWN`. Read quickly, that reads as *this pipe and node's
streams do not mix*, and it would have sent the host's entry straight to an FFI
of its own.

It is a measurement about **adopting a handle another library created**. The
host's end is the opposite direction — libuv opens the pipe itself, with its own
`CreateFileW`, adopting nothing. The two share a noun and nothing else.

**Measured 2026-08-27**, against the shipped `createHostPipe`,
`createEngineReaderChannel` and its worker thread, with a `net` socket standing
in for the host:

| cell | reading |
|---|---|
| `net.connect` to the pipe | **connected** |
| control — a name nothing created | refused, `ENOENT` |
| control — the reader with nothing yet written | **timed out** at 403ms, reported as a timeout |
| 22 bytes written by the client | delivered, 22 bytes in 1 chunk, 12ms, byte-exact |
| the reader's `onEnded` during the run | never fired |

Both controls are load-bearing and neither is decoration. Without the first,
*connected* and *`net.connect` resolves for anything* are one observation.
Without the third, *the reader delivered nothing* and *the reader never ran* are
one observation — and this probe's reassuring answer is bytes arriving, so the
cell that must be able to report **nothing** is the one that proves the
instrument can see.

So the host entry is plain Node on both directions: `socket.on('data')` into
`HostRuntime.receive`, and `socket.write` behind `HostRuntimeTransport.write`.
No koffi in the host body, and `packages/kernel` gains no native boundary.

**What this does NOT measure, stated rather than absorbed.** The client here was
**not contained** — it ran as this user, in no AppContainer. Nothing here says
the shipped DACL admits a *contained* libuv. §4's table measured that for
`CreateFileW` as the spike issues it, and whether libuv asks for the same
desired access has not been read. That reading needs a contained process the
application itself made, which is the milestone this work is heading for, so it
is named here as owed rather than quietly inherited from the table above.

The DACL was also not under test and deliberately so: the probe passed this
user's own SID where a container SID goes, because resolving a real one creates
an AppContainer profile — machine state a probe has no business writing — and
the pipe's **creation flags** are what the cells above depend on.

---

## Note, 2026-08-27 — what the composition root's wiring must satisfy, measured before it is written

The wiring is the next unit and is not built. What is established here are the
two constraints it has to meet, both of which were assumptions until measured —
and one of which the obvious reading gets backwards.

**One host per ENGINE, not per document.** Decision 9c says so, and this ADR
already records a building seat proposing the opposite because "a host was
assumed to be per document", flagging it, and checking. The same assumption
arrived again while surveying the wiring and was checked the same way. So the
shape is a **single shared connection** with `create(docId)` minting only that
document's per-session directories and remote sessions on the shared client —
not a host per open document. `onEngineHostEnded` already takes a document
*list*, which is the design anticipating exactly this.

**The Win32 surface must be loaded lazily; the connection need not be.**
Measured 2026-08-27, peak RSS over a bare process, each cell one spawn:

| cell | over bare | marginal over `composition.js` |
|---|---|---|
| `koffi` alone | +2.4 MB | — |
| `win32HostSurface.js` | +2.7 MB | **+1.0 MB** |
| `engineHostConnection.js` | +10.1 MB | **below resolution** |
| `composition.js` | +10.5 MB | — |

The connection module looks expensive and is free: it costs what it costs
because it pulls `@monstera/kernel`, which `composition.ts` already imports, so
its marginal cost is **smaller than this instrument's 0.2–0.3 MB
within-invocation spread** and cannot be distinguished from zero. Importing it
statically is therefore not a regression.

`win32HostSurface.ts` is different. Its header says nothing is bound at import
time, and that is true of `koffi.load('kernel32.dll')` and **not** of
`import koffi from 'koffi'`, which is at module scope — so importing the module
puts the FFI in `main` permanently, at ~1.0 MB marginal. §9.17 argues main's
baseline from *"main runs the language runtime and nothing else … anything more
means it is loading something it has no business loading"*, and main has no
business holding the FFI: the host uses it, main does not. ADR-0025 lists koffi
at 2.9 MB as a regression class a baseline should catch.

So the surface is reached through a **dynamic import at the point the shared
host is first built**, and main pays nothing until a document is opened. That is
following §9.17 rather than amending it, so it is a note rather than a B4.

## Correction, 2026-08-28 — the deferral was a workaround around a conflict, and this was a B4 ([ADR-0028](0028-main-holds-the-process-creation-binding.md))

The last paragraph above is withdrawn. The one-host-per-engine constraint and
the measured table stand; the disposition does not.

**What the note got wrong is which sentence of §9.17 it was reading.** It read
*"anything more means it is loading something it has no business loading"* as
the rule and asked whether `main` could avoid the binding. The sentence three
clauses earlier assigns the FFI binding to `mupdf-host` **by name**, which no
import placement in `main` can satisfy: ADR-0022 makes `main` the process that
creates the host, creating it needs Win32, and Win32 needs the binding
*somewhere in `main`'s graph* whether it arrives at module evaluation or at
first open. Deferring changes when it is paid, not whether the clause is true.

So the note reached a placement that reads as compliance and is a workaround
around a conflict between two parts of the law — Rule 0's shape exactly, and
the tell was available on the page: the argument for the deferral was *what
§9.17 would object to*, which is a sentence being bent rather than applied.

The deferral is separately rejected on its own merits in ADR-0028, and the
reason is worth carrying back here because it falsifies this note's benefit
rather than merely outweighing it: a session is created at **open** (the
2026-08-27 correction above), the budget gate measures every role against a
document, and no role measures the composed `main` at all — so the state the
deferral protects is one no instrument observes.

> The withdrawn sentence's *"main pays nothing until a document is opened"* is
> also narrower than it reads: it is true of startup and false of the
> application's ordinary working state.

## Decision 15 — the startup check carries invariant 25(c), and its control is a listener main connected to first (decided 2026-09-01)

Invariant 25 names four properties. Three of them are asserted against the
shipped host: (a) integrity and (b) the job object are read by main between the
membership read and `resume`, and (d) filesystem reach is §5's startup check.
**(c) *no network* is asserted against `lowboxSpike.mjs` and against nothing
that ships**, and it has stood that way through three ranges.

### The recorded blocker was true of a design nobody proposed

Both FEATURES rows carry the same sentence: (c) *"needs a channel serving an
instrument, which ADR-0023 rejects by name"*. Checked against this document
before acting on it, and it does not hold.

- Nothing in *Rejected alternatives* rejects such a channel. The sentence is a
  compressed reading of §6's *instrument that gates nothing* — a warning about
  measuring what no decision turns on, which is the opposite of this: (c) is a
  property the law names, and the check it would join already **fails closed**.
- The channel is not hypothetical and would not be new. `engine/probe-containment`
  exists, runs `probeContainment` **in the host**, and is answered before the
  first document byte. (c) joins a check that ships; it does not ask for one.

So the blocker was a deferral that snapshotted what was hard when (d) had no
mechanism either, and its trigger could not notice the obstacle dissolving —
the channel arrived, and the sentence describing its absence stayed. **Triage a
deferral's reason against the tree, not only its trigger.**

### The decision

**§5's startup check attempts a loopback connection, and any bytes reaching the
host are `network-reachable`.** One request, three probes, one verdict.

The ordering argument §5 already makes is what admits the third probe unchanged:
the host is hostile by invariant 25's premise, and a report from it is evidence
only because ADR-0023 §1's third window is still shut — nothing it has processed
came from a document. A probe added *at that point* inherits the argument. One
added later would not, and this is the reason (c) may not be deferred to a
diagnostic channel opened after documents are flowing.

### The control is a listener main connected to FIRST, and a closed port is refused as its substitute

*"The connection failed"* is worth nothing when it would have failed anyway.
This repository has paid for that three times — a `.invalid` hostname, a remote
URL on a runner with no network, and the general form the third produced: **the
input must be one an absent guard would let through.**

Two candidates, and the cheap one is wrong:

| candidate | what it cannot separate |
|---|---|
| connect to a **closed** loopback port and read the error code | a closed port refuses everybody. Contained and uncontained both fail, and only the *code* differs — `ETIMEDOUT` against `ECONNREFUSED`. That is refusal and impossibility sharing an observation, wearing a thinner disguise, and it rests on a code comparison read on one machine |
| connect to a port **main is listening on and has just connected to itself** | nothing, which is the point |

So main binds `127.0.0.1` on an ephemeral port, connects to it **itself**, reads
the greeting the listener writes, and carries the byte count into the request as
`LoopbackTarget.mainReadBytes`. A caller that did not take that reading cannot
fill the field honestly, and a zero makes the whole run `unreadable` rather than
*contained* — `NegativeTarget.readableBytes`' shape exactly, and deliberately so:
one discipline, spelt once, not a second opinion about what makes a negative
probe admissible (B3a).

**The asymmetry against (d) is real and is stated rather than smoothed.** (d)'s
pair is two probes the *host* runs, each other's control. (c) has no positive —
the host must reach no network at all — so its control is a reading **main**
took. The two halves therefore live in different processes, which is why the
evidence field is on main's side of the request type and cannot be otherwise.

### The listener's cost, named rather than left implicit

A listening socket is a surface, and this one is opened by the process that owns
the document. Bounded on every axis available:

- bound to `127.0.0.1` explicitly, never `0.0.0.0`;
- an ephemeral port, so nothing can be waiting for a known one;
- open across one probe and closed in a `finally`, not for the host's lifetime;
- it speaks no protocol. It writes a fixed greeting, accepts nothing, and
  destroys the socket. A stray connection from elsewhere on the machine gets the
  greeting and nothing else, and cannot be distinguished by the listener from
  the host — which is why the *verdict* is not built from the listener's view of
  who connected, but from what the **host reports it read**.

That last clause is the one worth keeping: a design that counted connections on
main's side would let any other process on the machine manufacture a
`network-reachable` verdict against an innocent host.

### What changes, and what does not

- `ContainmentProbePaths` gains `loopbackPort: number`. The measuring half still
  receives no evidence it is judged against — `mainReadBytes` stays on
  `ContainmentProbeRequest`, which is main's.
- `ContainmentReport` gains `loopback: ProbeOutcome`. **No new outcome
  vocabulary**: a connect that yields bytes is `read`, one refused is `refused`,
  and the union already spells both. A second vocabulary for the same three
  answers would be exactly the second opinion B3a names.
- `ContainmentVerdict` gains `network-reachable`. It joins `containment-absent`
  as a loud case: the host looks healthy and is not contained.
- The `engine/probe-containment` schema gains one number in each direction.
- §5's diagnostic table gains a row.
- **`unreadable` stays terminal and stays the answer when main could not
  establish the premise.** *Could not look* and *looked and found containment*
  do not share an output, here as everywhere.

Order within `classifyContainment` is unchanged in kind and extended in the same
spirit: each negative side's own request validity is settled before its outcome,
because a refusal against something nothing could reach is not a refusal.

### Rejected, with mechanisms

**A separate `engine/probe-network` channel.** Rejected: two channels asking one
question at one moment, whose answers a caller could combine in the wrong order
or forget to combine at all. The property is *containment*, the check is one
check, and the verdict is one value.

**Asserting (c) from main by reading the container's capability list.** Rejected
on the rule that produced this whole branch — *only kernel-enforced mechanisms
contain native code*, and its corollary that configuration is not evidence. A
capability list is what was asked for, not what is enforced; the compiler-
mitigations check reads the PE image and not the build flags for the same reason.

**Leaving (c) to `lowboxSpike.mjs`.** Rejected: §6 already says which assertions
become proofs and where, and (c) is on that list. A property asserted only in
`scripts/research/` gates nothing by that directory's own charter, so the row
would stay owed while reading as covered.

**A remote endpoint under our control.** Rejected: it reintroduces the runner's
network as a confounder, adds a dependency on something outside this repository,
and would make a green board conditional on a host we do not run.

### What this does not decide

Nothing about (b)'s under-determined LowBox spawn axis, which is recorded at §5
and unchanged. Nothing about what the host may do with a network it is one day
granted — there is no such grant and this decision does not open one.

## Correction, 2026-09-09 — premise P1 is FALSE, and the diagnostic designed for it cannot run

§5's second expiry condition — *an elevated read of the install root becomes
available* — fired. The owner ran it on 2026-09-09 and reported three readings,
which agree:

| what was read | what it carried |
|---|---|
| `C:\Program Files\WindowsApps` itself | no `ALL APPLICATION PACKAGES` |
| a resource package | no `ALL APPLICATION PACKAGES` |
| a main package carrying executables (`22450.MarkdownViewerUWP_1.0.0.0_x64__0aqw1zw0x2snt`) | no `ALL APPLICATION PACKAGES` |

`ALL RESTRICTED APPLICATION PACKAGES` appears in none of them either.

What the installer writes instead is
`S-1-15-3-2708545350-743021937-…:(OI)(CI)(RX)` — **identical on both packages of
the same application, and not inherited**. That is the package's own identity
granted read-and-execute to its own files. `BUILTIN\Users` is present and does
not help: an AppContainer's access check *additionally* requires the DACL to
grant the token's own package SID, `ALL APPLICATION PACKAGES`, or a capability
the token holds — which is §4's 2026-08-24 correction, applied one directory
over.

**So P1's stated mechanism is false.** A packaged app reads its install folder
because Windows grants *that package*, not because caged processes get in by
membership. P1 is retired.

### What that costs, traced through this repository's code rather than restated

Three facts, each already readable here, and the conjunction is the finding:

1. `engineHostPlatform.ts` passes `containerName: CONTAINER` — a moniker **this
   application chooses** — and `win32HostSurface.ts` turns it into a SID with
   `CreateAppContainerProfile` followed by
   `DeriveAppContainerSidFromAppContainerName`. The SID is derived from our own
   name, so it is not, and cannot be, the SID the installer's ACE names.
2. `win32HostSurface.ts` encodes `Capabilities: null, CapabilityCount: 0`. The
   token holds no capability, so the third route through the access check is
   closed as well.
3. The install-root ACE names neither `ALL APPLICATION PACKAGES` nor our SID.

On a real Store install the contained host's token is therefore granted
**nothing** under the install root — which is where the Electron binary, the
entry script, koffi's own binding and the MuPDF shim all live. The reach the
host needs is exactly the reach it does not have.

### And the failure lands EARLIER than the branch §5 designed for it

§5 says of its diagnostic table that the first row *"is the one this section
exists for"*: a positive probe refused on an install-root path, naming P1.
**That row cannot execute.**

The probe runs *inside* the host — `probeContainment`, reached from
`hostEntry.ts` — and a host with no reach to the install root never gets that
far. **This is measured rather than predicted, twice, in this repository:**
`containerGrants.mjs`'s header states it as *"the token cannot execute the image
and the process dies before its first line"*, and
[ADR-0025](0025-mains-baseline-budget-is-derived-from-what-it-must-catch.md)
records an accidental instance of exactly it — a re-extracted Electron carrying
no application-package ACE, whose host *"dies before its first line rather than
reporting why. The ICU line is what that death looks like from outside."*
Whether the refusal lands at `CreateProcessW` or at image load, it lands before
anything in `packages/kernel` runs.

That instance is worth its own sentence, because it is the closest thing to a
rehearsal of a Store install this project has had: the condition arrived by
accident, and what it produced was a host that would not start and a diagnostic
pointing at ICU. Nobody reading that would have reached P1.

What a Store install would actually produce is a host that never connects,
which `remoteLifecycle.ts` classifies as a dead host and rebuilds against a
permanent condition until Decision 9's bound is spent. The diagnostic written to
name P1 is unreachable by construction — a designed failure path with no caller,
which is a shape this repository has met before and did not expect inside the
mechanism designed to announce a premise failure.

### This machine is structurally blind to it, and the blindness was chosen

`containerGrants.mjs` grants `ALL APPLICATION PACKAGES` in development, and its
header states the reason: *"Production reaches the runtime because MSIX grants
exactly this principal, so granting the same one here leaves **how the ACE
arrived** as the only difference between the two configurations."*

That premise is P1. With P1 false, development and production differ **in the
principal** — the one axis the choice existed to hold constant — and the
configuration that works is the only one anybody runs. This is audit item 3's
second question in its plainest form: *is there a defect this machine cannot
see?* There was, for as long as the branch has existed.

The grant itself stays correct as a development accommodation, because nothing
in a checkout supplies any principal at all. What is retired is its stated
reason, and `containerGrants.mjs` now says so rather than citing a premise that
has been withdrawn.

### Withdrawn, and not withdrawn

**Withdrawn:** P1. §5's heading that the no-runtime-grant branch is *primary*.
§5's diagnostic table's first row as a *reachable* diagnostic — its wording is
still what should be said, and there is no longer a place it can be said from.

The rejected alternative *"Assuming the Store install root grants `ALL
APPLICATION PACKAGES`, silently"* **keeps its conclusion and loses its premise**:
not assuming was right, and the startup check it argued for is what would have
caught this had a package ever been built. It caught nothing only because no
package exists.

**Not withdrawn:** that an MSIX application cannot write ACLs on its own
installed files. That is the constraint P1 was the other half of, and it is now
doing *more* work, not less — it is what makes the five measured grants
unavailable as a shipped mechanism whatever replaces P1.

**Not withdrawn:** ADR-0022. Nothing here is about the process type; a
`utilityProcess.fork` host would reach the install root and would have neither
of the two properties the AppContainer supplies.

## Decision 16 — install-root reach is a capability the token carries, and it is UNMEASURED (decided 2026-09-09)

P1's failure sharpens one question, and it needs no further elevated read: *if
the container's SID is one this application minted, what grants the host
anything?* The answer above is **nothing does**. This decides what follows from
that, and — as carefully — what it does not.

### Decided

**1. Nothing may assume install-root reach.** Not by membership, not by
inheritance, not by the container SID. Any design that needs the host to read the
install root owes a mechanism that names how, and the mechanism is not yet
chosen.

**2. The candidate set is these three, and the leading one is named.**

| | route | why it is or is not leading |
|---|---|---|
| **A** | carry the install root's own ACE **in the token's capability list** | Leading. The ACE is `S-1-15-3-…`, the capability authority, and `SECURITY_CAPABILITIES.Capabilities` is the array an AppContainer access check consults. It writes no ACL and gives up no containment, which makes it the only candidate compatible with the constraint that outlived P1 |
| **B** | run from an app-writable copy — runtime, koffi and shim into local app data at first run, where the app *can* set ACLs | Not leading: it duplicates the whole Electron payload, makes that copy's integrity this application's problem, and puts a second set of native binaries on disk whose provenance nothing checks |
| **C** | retake ADR-0022 — the utility-process host with grants (a) and (b) | §5 already names this as the fallback. It gives up the AppContainer, which is what supplies invariant 25's network and filesystem halves, so it is where this goes if A cannot be made to work |

Under **A** the capability SID is **read back from the install root's own DACL**
and never derived from the package family name. Windows owns that derivation,
and re-implementing it here would be a second opinion about an external
authority's answer (B3a) — the same shape that produced three findings in one
day.

**3. A is unmeasured, and it does not ship until it is measured.** What is
unproven is one sentence: *whether a lowbox token this application creates,
carrying a capability SID this application did not declare, is granted by an ACE
naming that SID.* Nothing in this repository has ever put a capability in a
token — `lowboxSpike.mjs` says so in its own *what this does not answer* list:
*"The container is created with none. A host that needs one is a different
measurement."* The gap is declared, which is why it can be pointed at rather
than discovered.

**4. The measurement is a differential in `lowboxSpike.mjs`, never a new
instrument.** WW-1 consolidated the second containment instrument away and the
file records why — *"two instruments measuring two process types breaks RR-2's
premise that every containment conclusion comes from one"*. The cells it needs
are the ordinary four: a contained cell **with** the capability against a
directory granting only that capability; the same cell **without** it; an
uncontained cell reading the same path, so a refusal is attributable to the ACL
and not to a missing file; and a directory granting neither, so the first cell's
success is attributable to the capability and not to something ambient. The
negative target must be one the **absent** mechanism would let through, which is
this project's standing rule for negative probes.

**5. The measurement needs a surface change, and that ordering is stated so it
is not taken as licence.** `win32HostSurface.ts` hard-codes
`CapabilityCount: 0`; a capability cannot be measured through it as written. The
change that unblocks the measurement is an **optional** capability list on the
surface with `engineHostPlatform.ts` passing none — the spike being the only
caller that passes one. That is a parameter, not a default and not a shipped
grant, and it is B4-legal only in that order: this decision first, the parameter
second, the measurement third, and a shipped default never until the measurement
says what it should be.

**6. The second engine's host does not generalise the containment branch.** The
host body — pipe framing, session table, command routing, the per-writer derived
schema — depends on none of this and is built now. What waits is any move that
makes one containment mechanism serve two hosts, because generalising a
mechanism whose premise is known false fixes the wrong shape in two places
instead of one.

### Rejected here, with mechanisms

**Concluding that A works because the SID's class says it is a capability.** The
class is what makes A *plausible* and is not evidence that a token may carry an
undeclared one. This is the difference between a configuration and an
enforcement, which Decision 15 already rejected an assertion for — *"a
capability list is what was asked for, not what is enforced"* — and it applies
with more force to a capability list nobody has ever tried.

**Deciding A, B or C now on the readings alone.** The readings settle what is
*broken* and say nothing about which repair holds. A decision taken here would
be a preference wearing a measurement's clothes, and this ADR has one of those
in its history already.

**Leaving §5's P1 diagnostic where it is.** It cannot fire from inside a host
that cannot start, so leaving it is keeping a branch that reads as coverage. Its
wording moves to where a host fails to *start* — which is the factory, and which
is owed on `docs/FEATURES.md`'s packaging row with the rest of this.

**Treating this as a Stage 5 blocker.** It is not. No editing row reaches the
install root, the containment branch is orthogonal to what a command does, and a
stage held behind a packaging decision would be the ordering failure ADR-0010's
correction just cost a day to unpick.

### What this does not decide

Which of A, B or C ships. What the capability list's contents are on a machine
where the install root cannot be read at all. Whether the development grant's
principal should change to match production once production's principal is
known — that is a question for the range that takes A, and changing it now would
be a second guess at a mechanism that has not been measured.

## Correction, 2026-09-30 — the installed host STARTS, and what contains it is exactly the package

The owner installed MSIX 0.1.1.0 (ADR-0123) on 2026-09-29. Documents opened and
their pages drew; every command failed with *"Monstera can no longer work on this
document"*. The installed app's log, five opens, one line each: *"the engine host
was created and is not contained (containment-absent): The host read 64 bytes of
…\engine-sessions\containment-negative, which it was not handed."* The host
started, ran its startup probe, and the probe refused it. The 2026-09-09
correction had predicted a host that never reaches its first line.

### Measured, two runs one variable apart

`scripts/research/packagedHostToken.mjs` creates the host with the **built**
`win32HostSurface.js` and the product's moniker, suspended and never resumed, reads
its token from outside, and answers each access question with a real `CreateFileW`
under that token. It was run inside the installed package's context
(`Invoke-CommandInDesktopPackage`, no install and no elevation) and from an
ordinary shell. Its positive control refuses a run that claims a package and has
none.

| | parent WITH the package identity | parent WITHOUT it |
|---|---|---|
| the host's own package identity | none | none |
| the host's container SID | `S-1-15-2-367305245-…-3626975993-565450032-1084817220-2583288092-2996711678` — the package's seven sub-authorities, then the moniker's four | `S-1-15-2-99742179-…-2996711678` — seven |
| the host's capabilities | `S-1-15-3-367305245-…-3626975993` — the package's own capability SID | none |
| a file in the package's data folder (the negative file's shape) | **opened** | refused (5) |
| `Monstera.exe`, `hostEntry.js`, `monstera_mupdf.dll` under the install root | **opened** | refused (5) |
| the app's `settings.json` | **opened** | refused (5) |

**The mechanism, in one sentence:** in the installed app `main` has a package
identity, so `CreateAppContainerProfile` and
`DeriveAppContainerSidFromAppContainerName` mint our moniker as a **child
AppContainer of the package**, and Windows gives a child container's token the
package's own capability SID — the principal MSIX grants read-and-execute on the
install root and full control on the package's data folder — so the host reads
everything the package owns, the negative file included.

A deny does not take it back. An inheritable deny ACE, read back as *Deny
FullControl* first in the file's order, naming the capability SID in one layout
and the host's container SID in the other: the host still opened the file in
both. So the reach cannot be subtracted by the ACL of the folder it reaches.

### What this withdraws, and what it does not

**Withdrawn:** the 2026-09-09 correction's fact 1 (*"the SID is derived from our
own name, so it is not, and cannot be, the SID the installer's ACE names"*) and
fact 2 (*"the token holds no capability"*) — both true outside a package and
false inside one — and its conclusion that the host *"dies before its first
line"*. That conclusion was reasoned from two facts measured in development and
never from a package, which is item 5 of the stage audit: asserted, not executed.

**Not withdrawn:** P1's retirement. The run without a package identity is refused
all three install-root files, which is P1's failure measured rather than read off
an ACL. **Not withdrawn:** the startup check. It is what turned a host with the
package's whole reach into a refused document rather than a silent one.

### What it does to Decision 16

Route A — *carry the install root's own ACE in the token's capability list* — is
**already the installed app's state**, delivered by Windows rather than by us,
and it is measured to be exactly as broad as the package: the one capability that
opens the install root opens the data folder, where the settings, the secrets
file and every host's session directory live. So A as written cannot contain a
host, and the three hosts and three converters all hold the same capability, so
each can also read the others' session directories — invariant 25(d)'s
cross-document half. Decision 16 is still open, now with the premise corrected;
which route ships is an architecture decision and the owner's.

### Note, 2026-09-30 — the route the owner preferred is closed by Microsoft's policy

Three routes were put to the owner: keep the app's data outside the package's
storage, run the hosts from a copy, or give up the AppContainer. The owner chose
the first for the test build, **on the condition that Microsoft's documentation
allows a Store app like this one to use it**. It does not. Read 2026-09-30:

- [`desktop6:FileSystemWriteVirtualization`](https://learn.microsoft.com/en-us/uwp/schemas/appxpackage/uapmanifestschema/element-desktop6-filesystemwritevirtualization)
  (page dated 2026-06-05): *"This element is currently intended to be used only by
  certain types of desktop PC games that are published by Microsoft and our
  partners. It requires the **unvirtualizedResources** restricted capability."*
- [App capability declarations](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/app-capability-declarations)
  (dated 2026-09-08), `unvirtualizedResources`: designed for those games and for
  packages with an external location, and *"not intended to be used for other
  scenarios, because it could compromise the system's ability to uninstall
  cleanly."* Restricted capabilities are *"subject to additional Store onboarding
  policy and review"*; sideloading needs no approval.
- [Flexible virtualization](https://learn.microsoft.com/en-us/windows/msix/desktop/flexible-virtualization)
  (updated 2026-01-28): unvirtualizes only named folders under `AppData`, *"was
  introduced in Windows 11"* — ignored on Windows 10, where the whole-AppData
  declaration applies — and its example declares the same `unvirtualizedResources`
  capability.

So neither form is available to a Store app of this kind, and by the owner's
condition neither the first route nor the second was built. The same page
records a fact that bears on the question without a capability: outside
`AppData`, *"the app can write to any location where the user has write
access, including other parts of `%userprofile%`"* — writes there are not
virtualized, and the measured refusal of a folder the package does not own
applies to them. Whether that is acceptable is the owner's.

## Decision 17 — route D: the host keeps the package's reach, and main takes the package's permission off its data (decided 2026-09-30)

**The owner's decision**, after the note above: measure a fourth route before B or
C — keep the host the package's child container, so it keeps reaching the install
root, and take the package's permission away from the app's data instead. Main runs
as the user; the host has only the package's capability; a folder whose DACL is
**protected** — no inheritance — and grants the user, SYSTEM and Administrators
refuses the host and not main.

### Measured, 2026-09-30, in the installed 0.1.1.0's identity

`scripts/research/packagedHostToken.mjs --route-d`, run through
`Invoke-CommandInDesktopPackage` (no install, no elevation), the layout built
exactly as main would build it — through the virtual `%APPDATA%` path, from a
process with the package's identity:

| cell | answer |
|---|---|
| main sets the protected DACL on its redirected folder | yes — read back: Administrators, SYSTEM, the user, nothing inherited |
| the host reads a file in the locked folder | **refused** (5); listing and creating refused too |
| CONTROL: the same host reads a file in a sibling folder still inheriting the package ACE | opened — so the refusal is the lock |
| the host reads its session folder, granted explicitly under the lock | opened |
| the host opens `Monstera.exe`, `hostEntry.js`, the shim under the install root | opened |
| main reads and writes the locked folder | yes |

**What else the package's identity opens** (the owner's question b), each by the
host's own token: it can **create files** in `LocalState`, `RoamingState` and
`TempState` — a channel between two hosts, which is invariant 25(d) failing — and
list `LocalCache` and `Settings` and read `Settings\settings.dat`. It is refused
`AC`, `AppData`, `SystemAppData` and the registry hive files `User.dat` and
`UserClasses.dat`, the process's real `%TEMP%`, and a named event main created.
Outside the app's own folder `LocalCache` holds only empty folders. The package
capability's ACEs on those five folders are **explicit**, written by the
installer, and the user has full control of them.

**The same lock on a real package folder** (`TempState`): the host refused listing
and creating, the control `LocalState` still open, main still creating. **A
re-registration** (`Add-AppxPackage -Register … -DisableDevelopmentMode`, no
elevation) **did not put the ACE back.** An app UPDATE needs an install and so an
elevation: `TempState` is left locked as the sentinel, and the owner's install of
0.1.2.0 over 0.1.1.0 is the measurement.

### Decided

1. **In an installed build, main locks the package's data folders at every start,
   before any host is created:** `LocalCache` (which holds the app's data and
   everything else redirected from AppData), `LocalState`, `RoamingState`,
   `TempState` and `Settings`, each to the protected DACL
   `D:P(A;OICI;FA;;;<user>)(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)`, composed once in
   `hostDacl.ts` beside the session folders' own. Every start rather than once,
   because whatever Windows does to them between starts — an update, a repair, a
   reset — is then undone before a host exists. A folder already carrying it is
   left alone, so the common start writes nothing.
2. **A startup check reads the five DACLs back** and refuses to create any host
   while one is not protected or names any `S-1-15-` principal. Its control is an
   unlocked folder, which it must refuse. The host's own containment probe stays
   exactly as it is — its negative file now sits in a locked folder.
3. **The package root is found through the authority**, never assembled: the
   final path of `userData` (the redirection resolved, as the log reveal does), up
   to its `LocalCache`, and checked against `GetCurrentPackageFamilyName`.
4. **Development is unchanged**: a checkout has no package, so there is nothing to
   lock and no check to run; the dev grant (ADR-0027) keeps its reason.

### Rejected

- **Route B (run from a copy) and route C (give up the AppContainer)** — the owner's
  to take, and not needed while D holds.
- **Locking the app's own data folder alone** — the host could still write to
  `LocalState`, `RoamingState` and `TempState`, measured.
- **A deny ACE** — measured ignored for a capability and a container SID alike.
- **Locking once, at first run** — nothing would notice Windows undoing it.

### Not yet measured, and owed

Whether an app update restores the ACE: read from the `TempState` sentinel after the
owner's install of 0.1.2.0. Decision 1 makes the answer a question about one start
rather than about safety, and the answer is recorded either way.

### Addendum, 2026-09-30 — Chromium's own processes, measured under the lock before 0.1.2.0

**The owner's question:** does any process Electron itself starts run in an
AppContainer or LPAC and need the app's data, and does Chromium write its own
`S-1-15-` ACEs onto `userData`? Either would break the app under the lock or make
the startup check refuse every host.

**Measured** with `scripts/research/packagedChromiumSandbox.mjs` against the
installed 0.1.1.0, with the five folders locked by the built `packageDataLock.js`
exactly as main will lock them. The app was started through its AUMID. A generated
test document was handed to it and opened, and the Assistant fetched Anthropic's
model list: Settings then read *"Listed by Anthropic this session"*, where before the
run it read *"has not been asked this session"*.

| process | AppContainer | integrity |
|---|---|---|
| main | no | medium (`0x2000`) |
| renderer | no | untrusted (`0x0`) |
| GPU | no | low (`0x1000`) |
| network service (`network.mojom.NetworkService`) | no | medium |
| crashpad | no | medium |
| our engine host (`hostEntry`) | **yes**: the package's child container, one capability | low |

The reader's controls separated on the same run. This process read as not a
container; `SearchHost.exe` read as one. `StartMenuExperienceHost.exe`, the first
choice, reads as not a container, and the control refused it. The LPAC distinction
was not measured, because no LPAC process existed on the machine to control
against. It does not bear on the answer, since an LPAC token also reads as an
AppContainer.

**Chromium does write `S-1-15-` ACEs into `userData`.** On `Network`, `Cache` and
`Shared Dictionary`, and only there, it adds two explicit ACEs for one named
capability, `S-1-15-3-1024-395641907-…-3061173417`. They are present from 0.1.1.0's
earlier runs; its name was not derived. Twenty-one candidate names were derived
through `DeriveCapabilitySidsFromName` with the instrument's `capability` mode, among
them `lpacNetworkService`, `chromeNetworkService` and `lpacChromeInstallFiles`, and
none matched. No process in the run holds that
capability: the network service is not in a container.

**Neither consequence follows**, and each was read rather than argued:

- **The lock keeps Chromium's grants.** After the lock, the three folders still
  carry exactly those two ACEs; only the package's inherited ones are gone. Explicit
  ACEs on a child survive the propagation of a new DACL above it.
- **The startup check is not tripped.** It reads the five top folders, and after
  the run all five still read `PAI` with no `S-1-15-` principal. Chromium wrote
  nothing onto them.
- **Nothing lost its data.** Every Chromium process that writes the profile runs as
  the user, which the lock grants full control. `Preferences` and Local Storage were
  written during the locked run. The lock changes the DACL only, never the integrity
  label, so the low-integrity GPU process is exactly where it was.

**And the product's own containment check changed its answer.** Every earlier open
in 0.1.1.0's log is poisoned *"not contained (containment-absent)"*: the host read
`engine-sessions/containment-negative`, which is finding 1a. Both locked runs opened
the document with the engine host alive and its session folders created. The log
shows only the ordinary shutdown line at exit.

**No change to Decision 17.** The design holds as decided, and 0.1.2.0 is built from it.

### Amendment, 2026-09-30 — point 3's resolver was not an authority, and Windows has one

**What failed.** Before handover, the built layout was run inside the installed
package's identity (`Invoke-CommandInDesktopPackage`). The check refused, correctly:

```
FAILURE package-data-unlocked the package's data root was not found:
C:\Users\<user>\AppData\Roaming\Monstera PDF Editor is not under a LocalCache folder
```

It failed closed, so no host was created. It would also have refused every host on
the owner's install.

**The mechanism.** Point 3 took the package root from the final path of `userData`.
That path lands in `LocalCache` only while no folder of the same name exists in the
real `%APPDATA%`. Once one does, the package's merged view resolves the name to the
real folder. One existed here: created at 06:31:48 by an earlier layout run, whose
executable sat outside the install root and was only partly redirected. Launches
through the AUMID at 05:45 had created nothing there. The 1c measurement read
`LocalCache` because no such folder existed then. So the rule answered *where does
this name resolve today*, not *where is this package's data*. Anything that makes a
same-named folder changes its answer: a development run, or the unpackaged flavour
ADR-0018 keeps the seam for.

**The authority**, measured the same day with a scratch probe
(`scratchpad/item1/packageRoot.mjs`, run from a plain process):

| call | answer |
|---|---|
| `DeriveAppContainerSidFromAppContainerName(<family>)` | `S-1-15-2-367305245-…-3626975993`: the package's SID, the same seven sub-authorities as the capability on its data folders and the prefix of every child container SID read in this ADR |
| `GetAppContainerFolderPath(<that SID>)` | `…\AppData\Local\Packages\tenslorinc.monsterapdfeditor.test_z2a54zn3xxk4m\AC` |
| CONTROL: the same two calls for a family that is not installed | `GetAppContainerFolderPath` answers `0x80070002`, not found |

**Amended point 3.** The package root is the parent of the folder
`GetAppContainerFolderPath` returns for the SID Windows derives from
`GetCurrentPackageFamilyName`. It is accepted only when that folder is named `AC` and
its parent is named after the family, ignoring case. Windows returns the family in
lower case. Any failure refuses host creation, as before. `userData` is no longer
read, so the check stops taking it.

**Rejected:**

- **Assembling `%LOCALAPPDATA%\Packages\<family>`.** It agrees with the authority on
  every reading so far. It is still a second opinion about where Windows keeps a
  package's data, and B3a is the rule against that.
- **Keeping `userData` and removing the real folder.** That fixes one machine and
  leaves the rule wrong for the next one.

### Correction to that amendment, 2026-09-30 — its authority was measured outside the identity, where the app never runs

**What failed.** The built 0.1.4.0 layout, run in the package's identity, refused
every host again, failing closed:

```
FAILURE package-data-unlocked the package's data root was not found:
the derived SID could not be written as text
```

**The mechanism.** The amendment's table was read from a plain process. Asked from
*inside* the identity, with the probe given an output file because
`Invoke-CommandInDesktopPackage` returns no stdout,
`DeriveAppContainerSidFromAppContainerName(<family>)` answers `S_OK` with a
**null** SID. `ConvertSidToStringSidW` then fails with 87. Outside the identity the
same call returns the package's SID, which is all the amendment had read. It is 1a
over again: a packaged process's AppContainer derivation is not the unpackaged one,
and **an authority is only one where it is asked from**. Point 3 was measured from
the one context `main` never runs in.

**The authority that owns the answer** is the redirection itself.
`SHGetKnownFolderPath(FOLDERID_RoamingAppData, KF_FLAG_RETURN_FILTER_REDIRECTION_TARGET)`
returns where the app's file-system virtualization sends the folder. Measured the
same day with `scratchpad/item1/redirectTarget.mjs`, **while the real
`%APPDATA%\Monstera PDF Editor` still existed**, the condition that broke the first
rule:

| asked | answer |
|---|---|
| inside the identity, with the flag | `…\AppData\Local\Packages\TenslorInc.MonsteraPDFEditor.Test_z2a54zn3xxk4m\LocalCache\Roaming` |
| inside the identity, without the flag | `…\AppData\Roaming` |
| CONTROL: outside the identity, with the flag | `…\AppData\Roaming`. Nothing is redirected, and the rule must refuse this |

**Point 3, as it now stands.** The package root is the folder two levels above
`SHGetKnownFolderPath(FOLDERID_RoamingAppData,
KF_FLAG_RETURN_FILTER_REDIRECTION_TARGET)`. It is accepted only when that path ends
`<family>\LocalCache\Roaming`, ignoring case, for the family
`GetCurrentPackageFamilyName` reports. Anything else refuses host creation. Neither
`userData` nor an AppContainer derivation is read.

**Rejected.** The first amendment's `GetAppContainerFolderPath` route: null inside
the identity, measured. Stripping four sub-authorities from a derived child SID:
correct on every reading here, but it rests on a SID layout nobody documents. That
is a second opinion about Windows' naming, and B3a is the rule against it.

**What transfers:** a probe of an identity-dependent API reports on the identity it
runs in. The outside reading is the control, never the measurement.

## Correction, 2026-10-03 — §3's primary is built, beside a per-call deadline (CR-SEC-09, the owner's decision)

A code review found §3's **primary** was never built: only the backstop, the job's `ProcessMemoryLimit`, existed.
And nothing turned *no answer* into a kill. A document that makes the engine loop holds the host's one thread, every
call for every document on that host waits, `engine/close` cannot be answered, and only quitting the application
ends it. The owner decided both are built. This correction records how, and where §3's wording no longer matches.

### 1. A per-call deadline, a mechanism §3 did not have

`client.ts` said *"There is no timeout, deliberately"*, because a host that is slow and a host that is gone are
different facts and only the transport can tell them apart. That still holds, and it missed a third state: a host
**alive and never answering**. Only a duration ends that.

- Each call has a deadline, worked out as it is sent: **120 s plus 5 s per MiB of the documents open then**
  (`HOST_CALL_DEADLINE`, `budget.ts`). The open documents bound what any one call is handed.
- A call past its deadline ends the connection with `deadline`. That kills the host and rebuilds it (Decision 9c),
  and 9a's two deaths poison the document that caused them, so a looping document cannot loop for ever.
- **Measured, 2026-10-03,** Windows 11 with 4 logical processors, real contained hosts and the kernel calls they
  make. The slowest legitimate call was a Word export of the 200 MiB scan fixture: 167 s and 275 s in two runs,
  1.38 s per MiB at the slower. Saving 10,000 pages took 5.1 to 6.9 s, and recognising a page of the scan 2.0 s.
  5 s per MiB is 3.6 times the slowest rate. A 10 MB document's deadline is about 3 minutes. At the open-document
  ceiling it is about 2 hours, where such an export may legitimately take about 35 minutes here.
- **Stated gap:** a compose-host call on a picked file that is not an open document (an image, a Markdown or
  converted Office file) is bounded by the floor alone.
- **Rejected:**
  - *A fixed figure.* It would have to be about 2 hours to cover the ceiling, and would leave a wedge that long on
    every small document.
  - *A deadline per channel through each call site.* It would be a second opinion per channel about cost, where the
    open documents already bound the input.
  - *A heartbeat.* A long native call blocks it exactly as a loop does.
  - *No deadline.* That is the finding.

### 2. The sampler, and where §3's *"kills it at the budget"* changes

With the job limit equal to the budget (§2: the whole 3 GB), a sampler that kills **at** the budget could never act:
the allocation that crosses it fails inside MuPDF first, which is the event §3 says the design is not.

- **Primary.** A worker thread in `main` samples each host's private commit, the figure the job's limit counts,
  every 100 ms. At **the budget less 512 MiB** it terminates the host itself, having first recorded the reason, so
  the ending `main` reads is reported as the memory budget rather than as a host that vanished.
- **Backstop.** The job limit, unchanged at §9.17's 3 GB.
- **Measured headroom, 2026-10-03,** with a sampler on its own thread (longest gap between samples 533 ms under
  load): the largest rise in private commit within 100 ms was 234 MiB, and within 250 ms 321 MiB, through opening,
  saving and a Word export of the 200 MiB fixtures. 512 MiB is 1.6 times the 250 ms figure.
- **Rejected:**
  - *Raising the job limit above the budget.* That is the raised number §9.17 refuses.
  - *Sampling on `main`'s event loop.* Measured starving: an event-loop sampler took 40 samples across a 27 s save
    where about 1,000 were due, and a save is when memory moves. What blocked its loop was not established.
  - *Killing from `main` on the worker's message.* A busy `main` would delay the kill by however long it is busy.

## Correction, 2026-10-03 — a host's ending counts against one document: the one whose call the host was running (P3, the owner's decision)

The live review of 3 October (finding P3): with two documents open, one made the engine fail twice, and the other,
which had done nothing, answered `document-poisoned`. Three mechanisms, read in the code:

1. `onEngineHostEnded` raised the count of **every document the supervisor held** (`sessions.documentIds()`), idle
   ones included. 9a says *every document that had a call rejected*, and the DDDD-17 correction says *an idle document
   is never incremented*. Neither was what ran.
2. 9a's protection for the innocent was reset-on-success, and `recordSuccess` had **no caller**. Called, it still could
   not have protected an idle document, which makes no call to succeed.
3. A document whose session was being created when another document's call ended the host was **counted twice for
   that one ending**: once by the death handler, which held its entry from `begin`, and once by `onDocumentOpened`'s own
   catch. It was poisoned at once.

The owner decided that the count, the poisoning and the recovery belong to the document that caused them, never to an
innocent one. This withdraws 9a's *a host death increments the count of every document that had a call rejected by
it*, its reset-on-success requirement, the row of its rejected table that rejects attribution, and DDDD-17's *the
residual is not closed*.

### Decided

- **Main sends each engine host one call at a time.** The host client puts a call on the wire only when no other is
  waiting for its answer. The rest wait in main, in the order they were made, inside the same bound:
  `ENGINE_HOST_MAX_IN_FLIGHT` now counts waiting and sent calls together, and exceeding it still ends the connection.
  So when a host ends, main knows which call it was running, the one sent and unanswered, without asking a host that
  invariant 25 says may be lying. A call's deadline starts when it is sent, so it times the call's own run and not its
  wait behind another.
- **A call belongs to the document whose lane made it.** `DocumentService` already marks the document of the running
  lane entry (an `AsyncLocalStorage`, kept to refuse lane reentry), and the client asks it as each call is made.
  - **Every per-document call to the MuPDF and PDFium hosts is made inside that document's lane.** Read 2026-10-03:
    every path from `DocumentCommands`, the command bus, open, reopen, replay, unlock and restore.
  - **A merge reads its source inside the target's lane**, so a call naming two sessions belongs to the document the
    command is for.
  - **Made outside every lane, and so belonging to no document:** `engine/close` as a document closes, the containment
    probe of a rebuilt host, and the compose host's calls.
- **An ending counts against that document alone, at the moment the connection ends.** A crash, a deadline and a
  memory kill are the same here: each happens during the call the host was running. Every other document's sessions
  are dropped and rebuilt as 9c says, and nothing counts against them. An ending with no call running, such as a host
  the system ended between calls, counts against nobody.
- **The open path no longer counts an ending.** The ending has already counted the right document, and the death
  handler has queued a reopen in this document's lane behind the open entry, so the entry stops there. A failure that
  is not an ending, where no host could be built, still spends one of its two attempts as before.
- **A replay that fails because the host ended is not `replay-failed`.** `replay-failed` is invariant 18 clause (i),
  for a log that will not re-apply. An ending during a replay is counted like any other ending, and the reopen it
  queues replays again.
- **Reset-on-success is withdrawn, and `recordSuccess` deleted.** It existed to undo counts given to documents that
  caused nothing. With the count exact, it could only undo a correct one: a document whose command ends the host, then
  answers a read, then ends it again would never reach the bound. Two endings caused by one document's calls poison
  it. Close-and-reopen is still the way back (DDDD-16 and DDDD-18 unchanged).

### Measured: the cost of one call at a time

2026-10-03, on this machine (Windows 11, 4 logical processors), a real contained host and the real shell. A 1-page
document's page text was asked for back to back while a 64 MiB, 4-page document's session was created beside it,
three rounds each way.

| | heavy session created in | light calls, median | light calls, slowest |
|---|---|---|---|
| calls overlapping | 406–485 ms | 9–10 ms | 57–78 ms |
| one at a time | 305–496 ms | 8–9 ms | 113–133 ms |

Most of a session's creation is main writing the snapshot, which is not a host call.

### Stated limits

- **A memory kill counts against the call that crossed the threshold**, which is the document that grew the host.
  When the documents' sessions alone hold the host near the threshold, a small document's call can be the one that
  crosses. Not seen; stated so it is not assumed away.
- **A merge whose source's bytes end the host counts against the target**, the document the command is for.
- **The PDFium and compose hosts count against nobody, as before.** Their endings clear and rebuild without the death
  handler; PDFium holds no per-document session.

### Rejected

- *Counting every document with a call in flight.* Calls overlap on a host today, because a handler awaits a file
  while another runs. That set names more than one document whenever two were busy, and one of them did nothing: this
  is DDDD-17's residual, kept.
- *The host reporting which call it is running.* A crashed host reports nothing, and invariant 25 treats the host as
  possibly compromised. Main's own record of what it sent needs neither.
- *The host running one call at a time instead of main sending one.* It costs the same, and the attribution would
  rest on the host keeping to it.

### Addendum, 2026-10-03 — a memory kill between calls counts against the last call's document

Found while moving the live proofs onto the rule above, before any of it was committed. The rule says *an ending with
no call running counts against nobody*, and that is wrong for one of the three paths. The sampler kills on a level, and
a session holds its memory between calls: the commit can cross during a call that has ended by the sampler's next
reading, 100 ms later at most (and 533 ms measured under load). Counted against nobody, a document whose session alone
holds the host over the threshold would be killed, reopened and killed again for ever, which is the loop 9a exists to
bound.

- **A memory kill counts against the document whose call the host was running, or, with none running, the document
  whose call it ran last.** That call is the one that grew the host or, at the latest, the one running when the sampler
  last read it below the threshold.
- **Every other ending between calls still counts against nobody.** A crash and a deadline happen during a call, so an
  ending between calls is the host ended from outside it.
- **Stated limit:** if another document's call ran in the interval between the growth and the sampler's reading, that
  document is counted instead.
- **Stated limit:** a host that keeps ending between calls, killed from outside, is rebuilt each time, and nothing bounds
  that, because no document caused it.

## Correction, 2026-10-18 — ONE sampling thread in `main` for every host, not one each (the owner's decision)

**What a thread costs.** Each host had two worker threads in `main`, its pipe reader (the addition of 2026-08-25) and
its memory sampler (the correction of 2026-10-03), and every worker thread is a whole V8 isolate. Measured, 2026-10-18,
this laptop: four idle worker threads started in `main` took its private memory from 123 to 172 MB, **12.3 MB each**
(`_review/workerCostProbe.mjs`, `fix-session-2/gate/workerCost-2.log`). The memory walk's M3 starts two hosts beyond
the first, four threads, about 49 MB of `main`'s 70 MB rise at the first edit.

**The sampler becomes one thread for every host.** It holds a table of the hosts it watches, each with its process id,
its kill figure and its own two flags, and on each round samples every one: the same read, the same kill at the budget
less 512 MiB with the KILLED flag set first, the same one message per host as its watch ends — killed, stopped, exited
or failed. A host is added and removed by a message on a port the thread reads between rounds, and a stop still wakes
it at once. One host's failure ends that host's watch only. The thread starts with the first host and ends when its
table is empty, so a closed and idle application holds none.

**What is unchanged:** the 100 ms interval, the kill and its order, the job's limit as the backstop, and the
per-host interface the connection takes (`start`, `killed`, `onMessage`, `stop`), so no caller changes.

**What it costs:** a round reads every host's commit in turn, a `K32GetProcessMemoryInfo` and a
`GetExitCodeProcess` each, so a host's sample is late by the others' reads; at three hosts that is microseconds
against a 100 ms interval and the 533 ms longest gap measured above.

**Rejected:**
- *Reading every host's pipe from one thread too* (about 12 MB more per host). Closed by the owner, 2026-10-18: a
  change to how a contained host's pipe is read, days before launch; reopened only if a measurement shows `main`'s
  memory hurting people.
- *Sampling on `main`'s event loop.* Rejected above for its starving, and unchanged.

**Proof:** `memorySamplerSurface.test.ts` runs the real worker against real child processes: two hosts watched by one
thread; the one that grows past its kill figure is ended and reported killed with its flag set, the other is not;
CONTROL: a host over its budget alone is ended and named exactly as before. The memory walk's M3 is measured again.

## Correction, 2026-12-20 — a thread in `main` that has called Win32 is kept for the next host, never ended

**What an ended thread leaves.** Opening and closing one document, thirty times in one window, took `main`'s private
memory from 155 to 321 MB, about 6.5 MB a document, with its JavaScript heap unchanged
(`scripts/research/repeatMemoryWalk.mjs --work open`); with another document open throughout, so that the host was not
stopped, it did not grow (173 to 162 MB over twenty). Each host's life started and ended two worker threads, its pipe
reader and, with the last host, the sampler. Measured in `main`, twenty threads of each kind started and ended: an empty
one, one that allocates and one that loads koffi leave nothing; one that makes a single koffi call leaves **3.06 MB**.
koffi 3.1.5 gives each thread a 1 MB stack and a 2 MB heap at its first library (`ffi.cc`, `AllocateMemory`) inside an
object made with `new InstanceData()` at load, and nothing deletes that object when the thread's environment ends: its
cleanup hook releases one function and returns. The cause is koffi's, and no setting of it frees the memory.

**So the threads are kept.** The sampler no longer ends when its table is empty: it waits, as it already does between
rounds. A pipe reader whose host has ended waits for the next host's pipe, and a host is given a waiting reader before a
new one is started. There are then as many readers as there were ever hosts at once, and none is left behind.

**How a pipe is read is unchanged**: one thread per host, its two-handle wait, its stop event, and one message for its
ending. The owner closed *every host's pipe from one thread* on 2026-10-18, and it stays closed. A reader that has been
stopped now waits for the read it cancelled to finish before it takes another pipe, because Windows may write to that
read's memory until then.

**What it costs:** a closed and idle application keeps its sampler and the readers it has used, 12.3 MB each by the
measurement above and koffi's 3, where it kept none of the threads and all of their 3 MB. This corrects the sentence of
2026-10-18 that such an application holds none.

**Rejected:**
- *A smaller stack and heap by `koffi.config`.* It makes the leak smaller and keeps it, and the stack is the one Win32
  itself runs on, with whatever an antivirus program hooks into it.
- *Keeping a fixed number of waiting readers.* One more host than that number at once, every time, is the leak again.

**Proof:** `readerHostSurface.test.ts` and `memorySamplerSurface.test.ts`, against real pipes and processes: a second host
takes the first one's thread, two at once take two, and a thread that fails is not given to another host. The walk above
is measured again after it.
