# ADR-0163 — A burn-in also takes the outline, the tags' text on a burned page, and private application data

- **Status:** Accepted
- **Date:** 2026-10-04
- **Amends:** nothing in `docs/ARCHITECTURE.md`. It widens what `applyRedactions` removes, inside the command it
  already is, as [ADR-0079](0079-a-burn-in-removes-every-copy-of-what-the-mark-covers.md) did, and adds no seam,
  channel or payload field.
- **Found by:** CR-DOC-14 (redaction leaves outlines, structure-tree text and other non-content copies).

## Measured, 2026-10-04

Each fixture carries the secret drawn on the page under the mark, and one more copy of it. Read back with pdf-lib
after a burn-in through `applyApplyRedactions`, against a serialise that burns nothing, which finds every copy.

| where the copy was | after the burn-in |
|---|---|
| an outline item's `/Title` | **left** |
| a structure element's `/Alt` and `/E`, the element tagging the removed text | removed, by MuPDF |
| the same element's `/ActualText` | **left** |
| a covered annotation's `/Contents`, when a structure element points at the annotation | **left** |
| the page's `/PieceInfo`, and the catalogue's | **left** |
| an inline `/ActualText` in the content stream, `BDC` with no `MCID` | **left** |

Two of these are MuPDF's, read in its 1.28.0 source, `source/pdf/pdf-op-filter.c`:

- `update_mcid` writes the edited ActualText into **`/Alt`** (line 872: `PDF_NAME(Alt), tag->actualtext.utf8`), so the
  element's `/ActualText` keeps the removed text while `/Alt` receives what was meant for it. And it runs only for a
  tag that something flushed into the output; a tag whose whole content was removed is popped from the pending list
  with neither string written.
- An inline property list is kept as it arrived (`bdc->raw`); only an `MCID` leads to the strings the filter edits.

The third is this build's: `removeCoveredObjects` deletes the annotation from the page, and the structure tree's
object reference (`/OBJR`) still names it, so the collection that finishes a removal keeps it, `/Contents` and all.

## Decision

1. **Every object reference in the structure tree to an annotation the burn-in deleted is removed**, so nothing
   keeps the annotation alive and the collection takes it. An element left with no content loses its `/K`.
2. **Every structure element whose content is on a burned page loses `/Alt`, `/ActualText`, `/E` and `/T`**, and so
   does each of its ancestors. The element is found through the page's `/StructParents` entry in the parent tree,
   which is the format's own map from a page's marked content to its elements. The tags themselves stay, so the
   document remains tagged. **The page is the unit, not the mark**, for `/Thumb`'s reason: MuPDF's filter is what
   knows which characters went, it does not report them, and what it writes is not to be relied on (above). This
   build cannot tell which element's text was under a mark, so it takes the text alternates of every element on
   the page.
3. **A burned page's `/PieceInfo` goes, and any burn-in removes the catalogue's.** Private application data is a
   format for whatever an application chose to keep, an editor's whole original artwork included; no region maps
   to it.
4. **The page's named marked-content property lists lose `/ActualText`, `/Alt` and `/E`**, under `/Resources`
   `/Properties`, on a burned page, by Decision 2's reason.
5. **Any burn-in removes the document outline**, and `/PageMode /UseOutlines` with it. ADR-0079 Decision 4's reason,
   unchanged: no region maps to a title, and matching the removed text against one is a search whose silence is the
   reassuring answer.

## What this costs, said plainly

A redacted document loses its bookmarks, and the alternate text of every tagged element on a redacted page, a
figure's description included. A person using a screen reader hears less on those pages. The tags stay, so reading
order and roles do not change.

## Rejected

- **Scrubbing the outline titles that contain the removed text.** ADR-0079's rejected alternative for metadata, for
  the same reason: another spelling survives it and the check reports success.
- **Removing the whole structure tree.** It takes every page's tags for a mark on one, and a tagged document is the
  accessible one.
- **Keeping the alternates of elements whose text was not under a mark.** It needs the characters MuPDF removed per
  element, which its filter does not report; deciding it here would be a second opinion about MuPDF's own
  redaction.
- **Patching MuPDF's source.** No patch mechanism exists in this repository and the vendored source is pinned
  unmodified; adding one is a provisioning decision with its own review, and the owner's.

## What remains, and it is MuPDF's

**An inline `/ActualText` in a content stream on a burned page survives** (the last row above). Reaching it needs
the content stream parsed and rewritten, and this build's only parser of content streams is MuPDF's: the binding
exposes no processor, and a second parser here is the second opinion B3a forbids. The two routes are a shim export
that runs MuPDF's own filter with a processor dropping those keys, or MuPDF fixing both defects upstream. Either is
a native change and is put to the owner rather than taken inside this decision.

## The question left for the owner

Keep the bookmarks as an option in the redaction confirm dialog, off by default, as the title is (ADR-0079,
answered 2026-09-21)?

## Correction, 2026-10-05: a burned page's copies are also in dictionaries it shares, and inside its forms

Found by the stage audit of `8f322ba7..974df9f5` (QQQQQQQ-9). Decisions 2 and 4 were built against a page that holds
its own resources and draws its tagged text itself. Measured against MuPDF 1.28.0 with the leak corpus, three shapes
kept the removed text in the file after a burn-in:

| where the copy was | why it stayed |
|---|---|
| a property list in resources the page inherits from `/Pages`, or in one resources object two pages share | the filter gives the burned page resources of its own and leaves the dictionaries it read where they were; the build read only the page's own after the filter |
| the element tagging text inside a Form XObject | it is found through the form's own `/StructParents`, never the page's |
| **the original form itself, its content whole** | the filter draws a filtered copy, and the element's `/Stm` still named the original, which kept it through the collection |

Decision 4 is corrected in two ways, and Decision 2 in one:

- **The lists are the ones in every dictionary the page read, before the filter and after it, and in its forms.** The
  filter copies a list it keeps into the new resources as the same object, and drops a tag none of whose content it
  wrote without copying its list (`pdf-op-filter.c`, `copy_resource` and `pdf_filter_EMC`), so text drawn as outlines
  is reached only through the dictionaries read before the filter.
- **They are stripped in place, not through a copy.** A copy kept the original for every other page that reads the
  dictionary, and under inheritance that is every sibling. **The stated cost widens:** another page that reads the same
  list loses its alternates too. Usage cannot be told apart without parsing content streams, which ADR-0163's last
  section already rules out for this build.
- **Decision 2's elements are also found through each Form XObject's `/StructParents`**, and an element's reference to
  a form the page no longer draws is pointed at the filtered copy, which keeps the same `/StructParents` and its
  marked-content operators. A reference on another page is left, since that page still draws the original.

Rejected: **keeping the copy-on-write and accepting the residue**, which leaves the removed text in the file in the
common case; **dropping an element's reference to the original** rather than repointing it, which also removes the
text and leaves the element naming no content.

## The owner's answer, 2026-10-05: no option to keep the bookmarks

The question above is answered: *"remove any bookmark that could reveal redacted text, with no option to keep them.
Safety first."* Decision 5 stands as built, and no control offers keeping the outline.

What the person is told changes, since a removal with no option must still be said before it happens: the Apply
redactions warning names the bookmarks among what is removed, as the setting's description and the help article do.
`actionDialogs.test.tsx` holds the sentence and that the dialog's only checkbox is the title's.

**Found while answering it, and put to the owner rather than built:** a named destination whose name spells the
redacted text survives a burn-in, in the `/Names` tree and in the catalogue's `/Dests` (measured 2026-10-05 against
MuPDF 1.28.0, a generated page). It is not a bookmark, and removing it breaks every link that jumps to it; renaming
the destinations and the document's own references to them would keep the links. Which is the owner's.

## The owner's answer on named destinations, 2026-10-05: renamed, so the links keep working

*"Rename them to neutral names so the links keep working."* A burn-in now gives every named destination a neutral
name (`D1`, `D2`, …) in the catalogue's `/Dests` and in the `/Names` tree, and every reference to one the same new
name: a link's `/Dest`, a GoTo action's `/D` wherever it sits (a link, a field, additional actions, the open action, a
`/Next` chain). All of them, since which names restate the removed text is not known here, as it is not for the
outline. A reference to a name defined nowhere is renamed too. The tree is rebuilt as one sorted node.

- **The references are found by walking every object**, because a destination is named from places with no common
  parent; it runs once per burn-in.
- **A GoToR or GoToE action is left.** It names a destination in another file, and renaming it would break that link
  without touching this document's names. **Stated cost:** such a name can still spell the removed text.
- **MuPDF 1.28.0 reads only `/Dests` when a document has it**, and never falls back to the tree (`pdf_lookup_dest`,
  measured on a generated document). Both stores are renamed through one map, so a name in both lands where it did in
  whichever store a reader consults.

`redactionLeaks.test.ts` holds it per store: the leak scan, which now reads names and dictionary keys as well as
strings, finds the secret in no name after a burn-in, and each link and the open action still resolve to page 2 by
MuPDF's own resolution. The controls are the same documents serialised with nothing burned, where the scan finds the
secret in the store's key and the three references and every link already lands on page 2. Mutations: no rename turns
both cases red on the scan; renaming the stores without the references turns them red on the landings.

Rejected: **deleting the destinations**, which breaks every link that jumps to one; **renaming only names that match
the marked text**, since the marked text is not known as text at this point and a near spelling would survive.

## Correction, 2026-11-06: the owner reverses the 2026-10-05 answer, and the person chooses

The owner's answer of 2026-10-05 above, *"no option to keep them"*, is reversed by the owner on 2026-11-06. The reason:
losing every bookmark for one redacted line is too high a cost, so the person now chooses. **Removing every bookmark
stays the default.**

The rule, as the owner set it:

- A tick box in the Apply redactions dialog, beside *Keep the title*, off by default: *Keep bookmarks on pages that
  aren't redacted*.
- **Off:** the whole outline goes, exactly as Decision 5 has it.
- **On:** a bookmark stays only if its destination resolves to a page in this document that this burn-in redacts
  nothing on. A page is redacted if it holds a mark this burn-in takes, so the *Page* and *Every page* scopes count
  only the pages they reach.
- A bookmark with no page in this document is removed: a web link, a broken destination, a destination in another
  file.
- When a parent goes and a child stays, the child moves up to the parent's level, in order, and the counts are made
  right.
- When no bookmark is left, the outline and `/PageMode /UseOutlines` are removed, as Decision 5 has it.
- It is a **required** field of the command beside `keepTitle`, spelt out on every call, so an absent field can never
  mean *keep*. The prompt on save, close, export, print or send applies with it off.

What this costs, said plainly: a kept bookmark's name can still say what was removed, even though it points at a page
nothing was removed from. The tick box's note says so. Decision 5's reason, that a title can spell the redacted text,
is unchanged; what changed is who takes that risk.

## Correction, 2026-12-20: the inline statement is taken too

*What remains* says an inline `/ActualText` on a burned page survives, and that reaching it needs a parser this build does
not have. It has had one since 2026-10-06 (`textOperators.ts`, ADR-0176), and the sentence outlived its reason. Measured on
the code before this correction: a line stating `KEPTWORD SECRETNAME`, redacted from the second word on, kept both words in
the saved file, in the page's own content and inside a form it draws. Each statement whose glyphs changed is now cut to
what is still shown or dropped (`statedText.ts`, [ADR-0301](0301-a-recognised-right-to-left-line-states-its-words-and-a-page-monstera-recognised-can-be-read-again.md) Decision 6).
