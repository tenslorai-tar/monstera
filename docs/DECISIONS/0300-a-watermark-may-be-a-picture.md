# ADR-0300 — A watermark may be a picture

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decided by:** the owner, 2026-12-19 (the request of 20 November): *Text* or *Picture* in the same window, with an
  opacity, an angle and a size, on this page or all, edited, removed and undone as a text watermark is. The shapes below
  are this build's.
- **Amends:** [ADR-0235](0235-stamps-are-drawn-by-the-mupdf-writer-in-the-text-boxes-faces.md) Decision 3 (what an
  appended stream may draw) and [ADR-0246](0246-a-stamp-is-marked-so-it-can-be-found-edited-and-removed.md) Decision 4,
  *"the faces and graphics states the stamp added stay in the page's resources, unused"*, for a picture only.
- **Builds on:** [ADR-0044](0044-an-image-reaches-the-engine-the-way-the-document-does.md), how a picture reaches the
  engine, and [ADR-0254](0254-a-command-that-places-on-pages-skips-a-page-that-shows-nothing-and-names-it.md), a page that displays nothing.

## Decision 1 — it is a watermark, drawn by the watermark's writer and marked as one

A picture watermark is one appended stream per page, the page's own content bracketed first, wrapped in the same
`/Artifact … /Watermark` and carrying the same record with the kind *Watermark*. So `document.pageMarks` finds it,
Remove takes it off and Edit replaces it with no new rule, and a text watermark and a picture one replace each other.

## Decision 2 — the picture is added once and every page names it

The stream draws an image XObject by a name its page's resources give it, and every page's name reaches one object. Its
opacity is the graphics state a text watermark's is, so a transparent picture keeps its own transparency under it.

## Decision 3 — its size is a share of the page

The scale is a percentage of the largest the picture can be, at its own proportions, inside the page as the reader sees
it, before it is turned. So one number suits a document of mixed page sizes, no length in points is asked of a person who
has a picture with none, and no position crosses: it is centred, as the words are.

## Decision 4 — main picks, main reads, and the window is told a name

*Choose a picture…* is answered by main's picker. Main checks the size and the file's own first bytes, and answers the
window a handle and the file's name: no path, and no bytes, since the window shows none. Main remembers WHICH file, not
its contents, so nothing the size of a picture stays in memory while a window is open, and reads it when the watermark is
added.

**The renderer sends the command with the handle where the bytes go, through `document.execute`, and main puts the bytes
in.** So a picture watermark meets every rule a command already meets there: the question a signed document asks, a
certified one's lock, the copy to work on, the pages left as they were, the undo step. A renderer still cannot express
the bytes: its form of the command has no field for them. A file gone since it was chosen, or one the decoder refuses, is
one failure, `picture-unreadable`, because a person does one thing about either.

## Decision 5 — changing a picture watermark's look sends no picture

Edit on a watermark that is a picture offers its settings and the picture already there. A changed opacity, angle or size
is its own command, `restyleWatermarkPicture`, which carries three numbers; the engine takes the picture from the
watermark it is replacing. The file it once came from may be gone, and nothing needs it.

## Decision 6 — removing the watermark lets the picture go

ADR-0246 Decision 4 left what a stamp added in the page's resources, because a name is harmless. A picture is megabytes
and may be the reason the watermark is being removed, so the names a removed stream drew are taken out of its page's
resources, unless something still on a page names them, and the file saved afterwards does not hold it.

## Rejected

- **One command with the bytes optional.** The asset axis says a kind carries bytes or does not (ADR-0044 Decision 2); a
  kind that sometimes does is the case every reader of that axis would have to ask about.
- **A channel of its own, as *Place image* has.** It would carry none of what `document.execute` does for a command that
  rewrites a signed document, and answering each again is a second dispatcher.
- **Holding the picture's bytes in main between the choice and the click**, as a signature's are. They are held there
  because the dialog previews them, and what is placed must be what was shown.
- **Recording the file's name on the watermark**, for Edit to show. It would put a name from the person's disk into a
  document they send to others.
- **A second reference to the picture in the record**, for Edit to find. A redaction rewrites what a page draws; a
  reference beside the drawing would keep the part it removed.
- **A size in points or pixels.** A picture's own size says nothing about a page, and the two pictures a person tries
  would each need a new number.
