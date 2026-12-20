# ADR-0301 — A recognised right-to-left line states its words, and a page Monstera recognised can be read again

- **Status:** Accepted
- **Date:** 2026-12-20
- **Decided by:** the owner, 2026-12-20 (a user's report, reproduced by the reviewing seat, and its addition): Hebrew and
  Arabic are written so that the words a person types are the words found; a page whose only text is Monstera's own
  layer can always be recognised again; exports and other automatic steps never do; the person is asked before *All
  pages* reads a recognised page again, and told once of a layer an earlier version wrote backwards. The shapes are
  this build's.
- **Builds on:** [ADR-0051](0051-a-pre-read-may-be-parameterised-and-a-stored-effect-replays-it.md), the recognition and its writer;
  [ADR-0181](0181-right-to-left-text-is-written-in-drawing-order-and-read-back-as-typed.md), the one owner of text order.
- **Corrects:** [ADR-0163](0163-a-burn-in-also-takes-the-outline-the-tags-text-and-private-data.md)'s *What remains*.

## Decision 1 — a line with right-to-left letters is one piece of text that states its words

Each such line is a marked span whose `/ActualText` is the line as typed, over glyphs in typed order, each standing
where it is drawn. No order of glyphs alone is read back as typed by both engines: in drawing order MuPDF gives a line
with a number in it in the order drawn, and PDFium, the viewer in Chrome and Edge, gives the words of a Hebrew phrase
swapped whatever order they are written in. With the statement PDFium gives every line as typed; with the glyphs
agreeing with it so does MuPDF (`ocrTypedLine.ts` holds the readings). `bidiOrder.ts` says where each character is drawn,
and stays the only reading of the algorithm.

**A line with no such letter is the bytes it was.**

## Decision 2 — those lines have a font of their own, named for it

`MonsteraGlyphlessTyped`, beside `MonsteraGlyphless`: a code for each character at each width, a plain box for each that
nothing paints, and the widths that keep a line whole. Its NAME is how a new layer is told from an old one: right-to-left
letters in `MonsteraGlyphless` were written by an earlier version, backwards. Its codes are listed by character and never
in the order of the page, because a font's table stays in the file when words are redacted.

## Decision 3 — Monstera's own layer is not text the page HAS

*What is this page made of* counts the document's text and other programs' hidden text, and not Monstera's recognition.
So a recognised scan is still a picture, to recognition, to Enhance scans and to Crop to paper. Beside the kind, a page
says whether it carries Monstera's layer and whether an earlier version wrote right-to-left letters in it.

## Decision 4 — only a person asks for a page to be read again

Recognising chosen pages reads each again and replaces its layer. *All pages*, where some already carry one, says how many
and asks: read them again, or only the new ones. Every other walk, an export's, the searchable copy's and the editable
presentation's, passes over a page with a layer, an old backwards one included: it is never rewritten unasked.

A page with a backwards layer is said so once for each document opened, with what to do about it.

## Decision 5 — a layer is taken off wherever its words are

A redaction rewrites a page's content as one stream, which took the layer out of reach of the rule that removed it: a
stream that is nothing else. The words are now taken by their font and their rendering, inside whatever stream holds
them, and the rest of that stream is untouched.

## Decision 6 — what a line states goes with what is redacted from it

MuPDF takes the glyphs under a mark and leaves an inline `/ActualText`, `/Alt` or `/E` as it was: ADR-0163 measured it and
left it, because nothing here could read a content stream. `textOperators.ts` has since 2026-10-06. After a burn-in each
statement whose glyphs changed is cut to the characters still shown, where the codes say which those are, and dropped
where they do not. It holds for every document and not only for a recognised one.

## Rejected

- **Marking the document right to left** (`/ViewerPreferences /Direction`): PDFium then reads its Hebrew lines as typed
  and its English ones backwards.
- **The words of a line as separate pieces, in any order.** PDFium sorts them by place.
- **Correcting old layers when a file is opened or saved.** It rewrites a person's file unasked, and the reversal cannot
  always be undone from what was written: a word's box is right and its letters' places are not known.

## What remains

- In Chrome and Edge a word found in such a line is shown by the whole line's box, and a bracket between two Hebrew words
  is given back turned round, as in any document there.
- Firefox's viewer reads no statement: a word is found and a phrase is not.
- A character past the BMP is two codes, as in every recognised line.

## Proof

`ocrTypedLine.test.ts` and `statedText.test.ts` in MuPDF; `proof:rtlrecognition` in PDFium, at each rotation, the old
writer's order as its control; a file recognised by the old writer read again; and the release walk, with a Hebrew scan of
its own.

## Decision 7, 2026-12-20 — the order of a line is asked in main too, and the algorithm is loaded there on first need

**Found by `proof:kernelload` on GitHub, red on both legs.** ADR-0172 put the shaper, the subsetter and the bidirectional
order in a host, and the proof holds `main`'s barrel to reaching none of them. This decision's writer is `main`'s: the
recognition layer is drawn by the pdf-lib writer (§3's table), whose words a network recogniser may have answered in
`main` itself, and the text layer's `direction` and *written by an earlier version* are read there from the page's text.

- **`bidiOrder.ts` may be reached from the barrel, and `bidi-js` is not loaded by importing it.** It is loaded by the
  first character at or past U+0590, where the first right-to-left letter is. A document with none never loads it.
- **Shaping and subsetting stay out, as they were.** What ADR-0172 kept from `main` is HarfBuzz reading a font file a
  document or a machine supplies, in memory the algorithm's library does not have: `bidi-js` is JavaScript over a string,
  opens no file and takes no font. The string is already in `main`, which searches it, and is bounded by the channel that
  brought it. So the font the layer carries is built from `sfntAssembler.ts`, which writes tables and loads nothing.

**Rejected:** asking a host for each line's order. A recognition `main` fetched would cross to a host and back for a
permutation of its own words, and the text layer would carry the algorithm's answer for every line of every page, to keep
from `main` a computation on text it holds.
