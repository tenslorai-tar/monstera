# ADR-0008 — Save mode is determined by the purpose of the save, not by a default

- **Status:** Accepted, with one question deliberately left open
- **Date:** 2026-08-16
- **Amends:** `docs/ARCHITECTURE.md` §4 (save pipeline) and §9 (invariants).
- **Evidence:** `scripts/spike/engineSpike.mjs` (R1–R5), and the incremental-save
  measurement recorded in [ADR-0007](0007-memory-budgets-and-the-document-size-ceiling.md).

## Context

An incremental save was executed for the first time while measuring the Stage 0
memory gate. It works: `canBeSavedIncrementally()` is `true`, saving one page
rotation appended exactly **201 bytes**, and the result reopened as 320 pages
with `/Rotate 90` intact and `countVersions()` 1 → 2.

The obvious next question is whether it should become the default. **It is the
wrong question.** Two cases are settled by the PDF format itself and are not
open to investigation, and treating this as a tunable default would leave both
to be discovered later — one of them as a security failure in shipped software.

## Decision

Save mode is a property of **what the save is for**. Three rules.

### 1. Never incremental when the purpose of the save is removal

Applies to: **redaction · sanitize · flatten · changing or removing
encryption · metadata scrub · password removal.**

These require a full rewrite with object garbage collection, and the output
must contain **zero prior revisions**.

The mechanism is the file format, not MuPDF's behaviour, so no test result can
change it: an incremental save *appends* a new revision and leaves the earlier
ones intact in the file. Anyone can walk the cross-reference chain backwards
and recover the previous revision — which, after a redaction, is the
un-redacted document. This is how real organisations have leaked documents they
believed were redacted.

It directly contradicts D7's promise of true content removal, so it is recorded
as an **invariant** (`ARCHITECTURE` §9.19) rather than as guidance. A redaction
that ships as an incremental save is a security defect, not a performance
choice.

### 2. Always incremental when a digital signature must survive

A full rewrite re-serialises the file and changes the byte ranges a PKCS#7
signature covers, which invalidates it. Also a property of the format. This is
the reason incremental save is worth having at all, and it is what makes D7's
"sign, then continue annotating without breaking the signature" possible.

### 3. Full rewrite is the default for everything else — for now

Ordinary edits (annotations, form fill, page-tree operations, rotation) use a
full rewrite today. This is the conservative choice: it is what the spike has
always exercised, and its output is predictable.

Whether incremental should become the default for ordinary edits is left
**open**, and is not to be settled by preference.

## The open question, and what must be executed to close it

Incremental save is currently proven for exactly one thing: a single rotation,
on one fixture, saved once. That is the easy shape. Before it becomes a
default, all of the following must be executed:

1. **Annotations, form fill, and page-tree operations** each saved
   incrementally, reopened, and verified — including a reorder, which rewrites
   the page tree in place and is the operation least like a leaf-attribute
   write.
2. **A document that already carries several incremental revisions**, saved
   incrementally again. Depth is the case where appending goes wrong.
3. **Growth behaviour over a long editing session.** Every incremental save
   appends; a session of hundreds of edits must not turn a 10 MB document into
   a 400 MB one. Measure, do not assume a compaction step exists.
4. **Does a full save preserve foreign annotations byte-identically?**
   Invariant L5 says a save never rewrites annotations the app did not author.
   A full rewrite re-serialises every object, so **L5 is currently assumed, not
   measured.** If MuPDF normalises string encoding, filter choice or
   compression on round-trip, then *full save already violates L5* — and that
   inverts this decision, because incremental would become the only mode that
   can honour it. The spike's current srcRef case checks that the foreign
   annotation *survives*, which is a strictly weaker claim than that its bytes
   are unchanged.
5. **Redaction of a document that already carries prior incremental
   revisions.** This is where rules 1 and 2 collide, and it is the case most
   likely to ship broken: verify the output carries no prior revisions at all,
   and that the redacted content cannot be recovered by walking the xref chain
   of the *output*. Verification must be by extracting text and searching the
   raw bytes, never by looking at the rendered page.

Item 4 is the one that could change the rule rather than merely confirm it, and
it is cheap. It should be executed first.

## Rejected alternatives

**"Default to incremental now."** Smallest writes, fastest saves, and it serves
L5 well by not touching bytes we did not author. Rejected because it is proven
for one operation on one fixture, and because items 3 and 5 above are exactly
the kind of failure that does not appear until a user has done real work.

**"Full rewrite always, simplest."** Rejected because it makes signature
preservation impossible, which is a D7 feature, not an edge case.

**"Make it a user setting."** A setting would expose a choice whose wrong
answer is a silent security failure in the redaction case. Rules 1 and 2 are
not preferences.

## Consequences

- `ARCHITECTURE` §4's "save is one pipeline" gains a mode selected by purpose;
  the pipeline itself (flush each writer once → atomic write → stamp saved
  version) is unchanged.
- Every command that will eventually route through the save pipeline must
  declare which of the three rules it falls under. A command whose purpose is
  removal cannot be added without classifying it.
- The Stage 7 security work inherits item 5 as a required proof, with a control
  case: the same redaction on a document *without* prior revisions must pass
  the same xref-chain check, so the check is proven to be looking at something.

## Correction, 2026-09-06 — item 4 has been executed, and its answer is no

Item 4 above still reads *"L5 is currently assumed, not measured"*, and it was
run on 2026-09-06. The body is left as written, because what was believed then
is the record; this is what the run found.

**A full save does not preserve foreign annotations byte-identically.** Against
MuPDF 1.28.0, on a plain save of an untouched document, two entries out of ten
come back re-encoded: a literal with balanced parens `(see (this))` becomes
`(see \(this\))`, and an ASCII hex string `<414243>` becomes `(ABC)`. Names,
numbers, arrays, already-escaped literals and UTF-16BE hex strings are all
untouched — the last being the form a producer uses for anything a person typed,
which is what decides the cost. `foreignAnnotations.test.ts` holds the
measurement and **pins the divergence set exactly**, so a version that stops
re-encoding, or starts re-encoding something else, is a red build.

**It does not invert this decision, which is the outcome item 4 was written to
allow for.** Both readings of what it would mean were on the table: byte-identity
holding would have confirmed the full-rewrite default, and a wholesale
re-serialisation would have made incremental the only mode that can honour L5.
The answer is neither. No foreign annotation loses a key, a value or a character,
so the property L5 exists to protect survives a full rewrite; the two spelling
changes are still byte changes, so anything covering those bytes breaks — and
this ADR already routes a signature-bearing save to an incremental one for
exactly that reason. Items 1, 2, 3 and 5 remain unexecuted and the default
remains full rewrite on their account, not on item 4's.

**L5's own text has been corrected** in `docs/ARCHITECTURE.md` §4, in the commit
that also defines the `srcRef` marking scheme the invariant had always named and
never had
([ADR-0043](0043-an-annotation-this-build-wrote-carries-a-private-mark.md)).

## Correction, 2026-11-06 — rule 2's appended save, made twice from one session, wrote a file that does not open

Rule 2's incremental save was correct once and wrong from the second time on, in one session. The mechanism, measured
on MuPDF 1.28.0 with a signed two-page document: after an incremental save into a buffer, MuPDF takes the
cross-reference section it just wrote, at its offset in that output, as the document's last one, while the next
incremental save is still appended to the bytes the document was opened from. So the second save's new section named
as its `/Prev` an offset of a file that is not there (`/Prev 18351`, opening with no page tree), and the third's named
its own offset (`/Prev 18352`), the shape `mupdfOpen.ts` repairs at open. That repair was never the fix: another
application reading the file does not make it, and a repaired open hides the revision structure a signature needs.

**The fix** is in `mupdfWriter.ts`' `rebasedOn`: after an appended save the session's document is reopened from the
bytes just written, so the next save appends to them; every earlier revision, the signed one included, stays byte for
byte. It covers every caller of the writer's serialise, so every route that appends (a save, a copy, a checkpoint, a
protected document's appended save) and any number of saves. A protected document keeps its key, reopened with the
session's password. The rebase reads the written file plainly first, with no repair, and a file whose own chain does
not read the session's pages is refused rather than handed out. `appendedUnderKey` was not affected: it opens a fresh
document for each signature and saves it once. `appendedSave.test.ts` holds it, each case failing without the fix.

## Note, 2026-11-06 — in the application the fault follows the person's FIRST Save, and a damaged file's next save

The local agent saw it after the first Save: open a signed copy, place a picture, Save, and the newest section names
itself as its `/Prev`. The same mechanism, measured on MuPDF 1.28.0 with raw incremental saves of a signed two-page
document: a serialise with no change since the document opened returns the file's own bytes and writes nothing (the
signatures panel's read on open is one), so it does not count. Placing a picture is followed by main's image refresh,
a serialise as held through the host's `engine/serialise`; that is the first appended write, sound. Save is the
second, with no change between the two, and MuPDF wrote its section at the refresh's offset, 18,352, naming
`/Prev 18352`: itself, with a plain open reading no pages. The earlier figure, a second save naming the first's offset,
is the same fault with a change between the writes. `appendedSave.test.ts`' case *the application's sequence* makes
those calls in that order at the writer, where both host routes end, and fails at Save without the rebase.

**A file the fault already wrote** opens, because `mupdfOpen.ts` repairs it, and this build's reader says its signature
covers what it signed, since the signed revision is intact inside it. MuPDF does not append to a repaired document, so
its next save rewrites it whole: the file comes out sound, with its pages, and the signature no longer covers it. The
save says so before it is made (`signaturesKeptBySave` answers *not kept*, the question ADR-0149 puts to the person).
A save that appended a sound section after the damaged one, naming the last section that reads, might keep the
signature; that is a reading, not run, not built, and put to the owner.

## Correction, 2026-12-19 — only a SAVE appends to the open document, and offsets are counted from `%PDF`

The correction of 2026-11-06 made every appended write the session's base, *so every route that appends (a save, a copy,
a checkpoint)*. That was too wide. An export, a print, main's refreshed image and the reading of a document's signatures
are not saves, and each left a revision in the open document: something added to a signed document, shown or exported, and
then taken back stayed readable in the file the person saved later.

Every append is now MuPDF's snapshot (`mz_write_revision` in the shim), which writes the changes after the document's
bytes and leaves the document as it was, so nothing has to be put back after it. Only a save reopens from what it wrote
(`rebasedOn`), so that the next save is a revision of the file that one left. `SerialiseOptions.append` says which a
caller is. `appendedSave.test.ts` holds both halves: an export between two changes leaves nothing in the file, and a
save between them does.

**And a second fault, in both libraries that append.** An offset in a PDF is counted from `%PDF`. MuPDF subtracts the
bytes before it only when it saves to a path (`pdf_save_document` sets `opts.bias`; `pdf_write_document`, which a
buffer goes through, does not: `pdf-write.c` 1.28.0), and pdf-lib never does. So a signed file with bytes before `%PDF`,
as a mail gateway leaves one, got a revision whose offsets were all that many bytes out: readable only by a rebuild, and
its next save then broke the signature. The shim's output counts from `%PDF`, and `pdfLibSession.ts` gives pdf-lib the
document without those bytes and puts them back (`leadingBytes.test.ts`). The check on an appended file passed these,
because MuPDF rebuilt them without saying so; `pagesWithoutRepair` now counts a rebuilt file as one that does not read.
