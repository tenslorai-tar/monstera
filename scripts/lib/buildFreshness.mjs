// @ts-check
/**
 * Whether an artefact a proof is about to read was built from the source it
 * claims to be about.
 *
 * ## Why this is a module and not a function in the proof that needed it first
 *
 * A proof that spawns Electron and reads the shipped bundle has no way to tell
 * "the shell behaves like this" from "the shell behaved like this at the last
 * build" — every case passes about whatever `dist/` happens to hold. The guard
 * that separates those two is one rule, and B3a says a rule with more than one
 * caller lives in one place: the second proof to spawn the shell would otherwise
 * write a second opinion about what *stale* means, agreeing with the first most
 * of the time. That is this repository's most expensive recurring shape, and
 * three of its instances were parsers.
 *
 * The rule itself has already been measured twice and both readings are encoded
 * in {@link newestMtime} rather than in prose someone re-derives.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

/**
 * One source-to-artefact edge, and WHO produces the artefact.
 *
 * The producer is declared rather than inferred from the path, because the two
 * kinds answer a staleness question differently and the difference is not
 * visible in a filename. `tsc` does not rewrite an output whose content did not
 * change, so a newer source proves nothing on its own and the compiler has to
 * be asked; esbuild and Vite rewrite theirs on every build, so for a bundled
 * artefact the timestamps are the whole truth.
 *
 * @typedef {[source: string, artefact: string, producer: 'tsc' | 'bundler']} BuildEdge
 */

/**
 * The pairs `rendererPolicy.proof.mjs` reads before believing its own output.
 *
 * Split in two because the proof has two call sites and they run in different
 * worlds: the declaration pair is read on every machine, the runtime pairs only
 * where Electron is provisioned. Calling both early would refuse on a machine
 * that never runs the runtime cases at all.
 *
 * @type {BuildEdge[]}
 */
export const RENDERER_POLICY_DECLARATION = [
  ['apps/desktop/src/windowPolicy.ts', 'apps/desktop/dist/windowPolicy.js', 'tsc'],
];

/** @type {BuildEdge[]} */
export const RENDERER_POLICY_RUNTIME = [
  ['apps/desktop/src/preload.ts', 'apps/desktop/dist/preload.cjs', 'bundler'],
  ['apps/desktop/src/window.ts', 'apps/desktop/dist/window.js', 'tsc'],
  ['apps/desktop/src/rendererHarness.ts', 'apps/desktop/dist/rendererHarness.js', 'tsc'],
  ['apps/desktop/src/rendererHarnessMain.ts', 'apps/desktop/dist/rendererHarnessMain.js', 'tsc'],
  // THE FIFTH, and finding GGGGG-1 (2026-08-29). Two cases there read the Vite
  // bundle — that the React shell mounted, and that its stylesheet applied —
  // and this list did not follow them. Editing `App.tsx`, running `typecheck`
  // rather than `build`, and running that proof reported both about whatever
  // was built last time.
  //
  // Against `index.html` rather than the chunk: the chunk's filename carries a
  // content hash and so is not a fixed path, while the HTML that names the hash
  // is rewritten by the same build. Against the SOURCE TREE rather than one
  // file, because the bundle's inputs are every module reachable from
  // `main.tsx`, and naming one of them would be a guard that passes whenever
  // the edit landed in a sibling.
  ['packages/ui/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
];

/**
 * What the rendered suites serve (`scripts/test/playwright.config.mjs`, HHHHHHHH-4): the renderer bundle, from the UI's
 * source tree and the two packages it bundles. Against `index.html`, for `RENDERER_POLICY_RUNTIME`'s reason.
 *
 * @type {BuildEdge[]}
 */
export const RENDERED_SUITE = [
  ['packages/ui/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
  ['packages/contract/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
  ['packages/shared/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
];

/** The palette's one driver (`packages/testing/src/palette.ts`), which the walks import from its build. */
/** @type {BuildEdge[]} */
export const PALETTE_DRIVER = [['packages/testing/src/palette.ts', 'packages/testing/dist/palette.js', 'tsc']];

/** @type {BuildEdge[]} */
export const CANVAS_PIXELS_RUNTIME = [
  ['apps/desktop/src/preload.ts', 'apps/desktop/dist/preload.cjs', 'bundler'],
  ['apps/desktop/src/window.ts', 'apps/desktop/dist/window.js', 'tsc'],
  ['apps/desktop/src/composition.ts', 'apps/desktop/dist/composition.js', 'tsc'],
  ['apps/desktop/src/canvasHarness.ts', 'apps/desktop/dist/canvasHarness.js', 'tsc'],
  ['apps/desktop/src/canvasHarnessMain.ts', 'apps/desktop/dist/canvasHarnessMain.js', 'tsc'],
  ['packages/ui/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
];

/**
 * The adapter `pdfiumAdapter.proof.mjs` and `editFidelity.proof.mjs` drive.
 *
 * One edge, because both proofs import exactly one built module and everything
 * they assert lives in it. A wider list would refuse a stale build over a file
 * neither can observe, which is the direction that gets a guard turned off.
 *
 * @type {BuildEdge[]}
 */
export const PDFIUM_ADAPTER = [
  ['packages/kernel/src/pdfiumFfi.ts', 'packages/kernel/dist/pdfiumFfi.js', 'tsc'],
];

/**
 * The page-content read's edges: the adapter, and the channels module whose bounds the proof reads the image budget from
 * (ADR-0210), so a stale build cannot hold the proof to yesterday's pixel limit.
 *
 * @type {BuildEdge[]}
 */
export const PDFIUM_PAGE_CONTENT = [
  ...PDFIUM_ADAPTER,
  ['packages/kernel/src/host/pdfiumChannels.ts', 'packages/kernel/dist/host/pdfiumChannels.js', 'tsc'],
];

/**
 * The routing a PDFium COMMAND is dispatched through, plus the adapter beneath
 * it.
 *
 * Three edges rather than one, because `pdfiumCommand.proof.mjs`'s subject is
 * the pair: an adapter that edits correctly and an execution that hands it the
 * right session are different facts. A stale `pdfiumSpecs.js` would dispatch
 * yesterday's routing against today's adapter and report it as this diff's
 * answer — which is the shape this whole module exists to refuse, arriving one
 * layer above the boundary rather than at it.
 *
 * `commandDeclarations.js` is here because the proof reads the routing table
 * before it runs anything through it: a case asserting `writer === 'pdfium'`
 * against a stale build is a case asserting what the table used to say.
 *
 * @type {BuildEdge[]}
 */
export const PDFIUM_COMMAND = [
  ['packages/kernel/src/pdfiumFfi.ts', 'packages/kernel/dist/pdfiumFfi.js', 'tsc'],
  ['packages/kernel/src/pdfiumSpecs.ts', 'packages/kernel/dist/pdfiumSpecs.js', 'tsc'],
  ['packages/kernel/src/pdfiumTextEdit.ts', 'packages/kernel/dist/pdfiumTextEdit.js', 'tsc'],
  // ONE OCCURRENCE REPLACED BY ITS POINT (ADR-0156), which the spec table routes `replaceTextAt` to.
  ['packages/kernel/src/pdfiumReplaceAt.ts', 'packages/kernel/dist/pdfiumReplaceAt.js', 'tsc'],
  // THE BLOCK GROUPING, which the block-edit cases read through to name what they edit.
  ['packages/kernel/src/textLines.ts', 'packages/kernel/dist/textLines.js', 'tsc'],
  [
    'packages/kernel/src/commandDeclarations.ts',
    'packages/kernel/dist/commandDeclarations.js',
    'tsc',
  ],
  // THE COMMANDS' WIRE FORM, whose encoders the proofs build each edit through (ADR-0142).
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.js', 'tsc'],
  // AN EDIT'S PIECES (ADR-0173): the planner, the catalogue the piece cases bind, and the subsetter each face goes
  // through — a stale one would set yesterday's words in yesterday's faces.
  ['packages/kernel/src/editPieces.ts', 'packages/kernel/dist/editPieces.js', 'tsc'],
  ['packages/kernel/src/editFaces.ts', 'packages/kernel/dist/editFaces.js', 'tsc'],
  ['packages/kernel/src/fontResolver.ts', 'packages/kernel/dist/fontResolver.js', 'tsc'],
  ['packages/kernel/src/fontSubset.ts', 'packages/kernel/dist/fontSubset.js', 'tsc'],
  // AND THE GLYPHS a face piece is set by (ADR-0173's correction).
  ['packages/kernel/src/textShaping.ts', 'packages/kernel/dist/textShaping.js', 'tsc'],
  // AND THE BOX a character no face carries is drawn in (ADR-0173 Decision 7): a stale one would draw yesterday's box.
  ['packages/kernel/src/boxFont.ts', 'packages/kernel/dist/boxFont.js', 'tsc'],
  // AND THE ONE RULE for a subset's name, by which an edit finds a sibling (Decision 4).
  ['packages/kernel/src/subsetName.ts', 'packages/kernel/dist/subsetName.js', 'tsc'],
  // AND THE PRODUCER'S PAGE the producer subset cases read (the owner's N14).
  ['packages/kernel/src/producerSubsetFixture.ts', 'packages/kernel/dist/producerSubsetFixture.js', 'tsc'],
  // AND THE FOUR THE PROOF IMPORTS DIRECTLY, which the case "every registered proof's imports are covered" named
  // (SSSSSSS-2): the operator numbering `pageRuns` is compared against (ADR-0176), the refusals it classifies, the
  // catalogue its face cases read, and the shared barrel its password cases take `HeldPassword` from.
  ['packages/kernel/src/textOperators.ts', 'packages/kernel/dist/textOperators.js', 'tsc'],
  ['packages/kernel/src/textEditRefusals.ts', 'packages/kernel/dist/textEditRefusals.js', 'tsc'],
  ['packages/kernel/src/fontCatalogue.ts', 'packages/kernel/dist/fontCatalogue.js', 'tsc'],
  // The catalogue is read as the host reads it, in its thread (the owner's Part 7 A).
  ['packages/kernel/src/fontCatalogueApart.ts', 'packages/kernel/dist/fontCatalogueApart.js', 'tsc'],
  // The threads an edit starts by path (ADR-0239) are not listed: the guard walks to them (`startedByPath`).
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
  // RIGHT-TO-LEFT TEXT AND A SCAN'S PAPER (ADR-0181): the order a line is drawn in and read back in, the cut of a line into
  // objects, the Arabic joining forms the proof reads directly, and the paper a scan's cover is coloured from.
  ['packages/kernel/src/bidiOrder.ts', 'packages/kernel/dist/bidiOrder.js', 'tsc'],
  ['packages/kernel/src/bidiLine.ts', 'packages/kernel/dist/bidiLine.js', 'tsc'],
  ['packages/kernel/src/visualPieces.ts', 'packages/kernel/dist/visualPieces.js', 'tsc'],
  ['packages/kernel/src/arabicForms.ts', 'packages/kernel/dist/arabicForms.js', 'tsc'],
  ['packages/kernel/src/paperColour.ts', 'packages/kernel/dist/paperColour.js', 'tsc'],
  // THE PREVIEW'S PLACEMENT, which the turned-and-scaled case holds the writer against (VVVVVVV-24).
  ['packages/ui/src/textPlacement.ts', 'packages/ui/dist/textPlacement.js', 'tsc'],
  // THE JOIN THE EDITOR SENDS, which the styled-join case sends as it is (VVVVVVV-18).
  ['packages/ui/src/textBlockOps.ts', 'packages/ui/dist/textBlockOps.js', 'tsc'],
];

/**
 * The read-back proof's edges: {@link PDFIUM_COMMAND}'s, and every module the other PDFium commands' specs live in,
 * since its subject is that ALL of them reach the read-back (ADR-0169) — plus the refusals it classifies by class.
 *
 * @type {BuildEdge[]}
 */
export const PDFIUM_READ_BACK = [
  ...PDFIUM_COMMAND,
  ['packages/kernel/src/pdfiumReplaceAll.ts', 'packages/kernel/dist/pdfiumReplaceAll.js', 'tsc'],
  ['packages/kernel/src/pdfiumPromote.ts', 'packages/kernel/dist/pdfiumPromote.js', 'tsc'],
  ['packages/kernel/src/textEditRefusals.ts', 'packages/kernel/dist/textEditRefusals.js', 'tsc'],
];

/**
 * The substrate `lineAgreement.mjs` scores this application's reading through.
 *
 * The instrument's whole subject is what `textStructure.ts` produces, so a stale
 * build would score the previous parser and attribute the answer to this one.
 *
 * **THE COMMENT HERE USED TO SAY that `textLayerBounds.mjs` imports the same
 * built module and does not guard it, "recorded rather than fixed in passing".**
 * A comment naming a gap is not a mechanism, and this one failed the disclaimer
 * test badly — it could have been written before the change it sat in. Finding
 * CCCCCC-4 closed it: `textLayerBounds.mjs`, `textFrames.mjs` and
 * `textLayerAgreement.mjs` all take this edge now, and
 * `buildFreshness.proof.mjs` derives the requirement from the scripts that
 * IMPORT a build rather than from the scripts that call the guard.
 *
 * @type {BuildEdge[]}
 */
export const TEXT_STRUCTURE = [
  ['packages/kernel/src/textStructure.ts', 'packages/kernel/dist/textStructure.js', 'tsc'],
];

/**
 * The rule that says what a page is made of, beside the parser that reads it.
 *
 * A separate pair rather than a widened `TEXT_STRUCTURE`: every other consumer
 * of that list reads the parser and not this, and adding a source to a shared
 * list makes those callers refuse for a file they never import. The proof that
 * needs both takes both, and its `expected` count says so at the call site.
 *
 * @type {BuildEdge[]}
 */
export const PAGE_KIND = [
  ['packages/kernel/src/pageKind.ts', 'packages/kernel/dist/pageKind.js', 'tsc'],
];

/**
 * The recognition adapter, beside the box rule it converts through.
 *
 * Two sources rather than one, and the second is the load-bearing half: the
 * conversion from Tesseract's raster pixels to the page's own space reads
 * `pageBoxes.ts`' displayed box, so a stale build of that module would have the
 * coordinate proof comparing against yesterday's idea of which region a page
 * shows — and every box would be out by the difference with no case naming it.
 *
 * @type {BuildEdge[]}
 */
export const OCR_RECOGNISE = [
  ['packages/kernel/src/ocrRecognise.ts', 'packages/kernel/dist/ocrRecognise.js', 'tsc'],
  ['packages/kernel/src/pageBoxes.ts', 'packages/kernel/dist/pageBoxes.js', 'tsc'],
  // AND THE WRITER the proof opens its pages through, which it imports directly (SSSSSSS-2).
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
];

/**
 * The scanned-table proof's modules (ADR-0233): the recognition it reads with, the layer writer it writes through, the
 * ruling finder and the reader under test, and the fixture.
 *
 * @type {BuildEdge[]}
 */
export const SCAN_TABLE = [
  ['packages/kernel/src/ocrRecognise.ts', 'packages/kernel/dist/ocrRecognise.js', 'tsc'],
  ['packages/kernel/src/ocrTextLayer.ts', 'packages/kernel/dist/ocrTextLayer.js', 'tsc'],
  ['packages/kernel/src/rasterRulings.ts', 'packages/kernel/dist/rasterRulings.js', 'tsc'],
  ['packages/kernel/src/scanTables.ts', 'packages/kernel/dist/scanTables.js', 'tsc'],
  ['packages/kernel/src/scanTableFixture.ts', 'packages/kernel/dist/scanTableFixture.js', 'tsc'],
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
];

/**
 * The scanned-bullet proof's modules: the recognition and the shape reader in it, the layer writer, and the two readers a
 * person meets the result through, the Word export's and Edit text's.
 *
 * @type {BuildEdge[]}
 */
export const SCAN_BULLETS = [
  ['packages/kernel/src/ocrRecognise.ts', 'packages/kernel/dist/ocrRecognise.js', 'tsc'],
  ['packages/kernel/src/listMarkers.ts', 'packages/kernel/dist/listMarkers.js', 'tsc'],
  ['packages/kernel/src/ocrTextLayer.ts', 'packages/kernel/dist/ocrTextLayer.js', 'tsc'],
  ['packages/kernel/src/wordPictures.ts', 'packages/kernel/dist/wordPictures.js', 'tsc'],
  ['packages/kernel/src/textLines.ts', 'packages/kernel/dist/textLines.js', 'tsc'],
  ['packages/kernel/src/pdfiumFfi.ts', 'packages/kernel/dist/pdfiumFfi.js', 'tsc'],
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ['packages/kernel/src/mupdfRaw.ts', 'packages/kernel/dist/mupdfRaw.js', 'tsc'],
  ['packages/shared/src/listEntry.ts', 'packages/shared/dist/listEntry.js', 'tsc'],
  ['packages/shared/src/index.ts', 'packages/shared/dist/index.js', 'tsc'],
];

/**
 * The right-to-left recognition proof's modules: the layer's writer and what it writes such a line by, and the readers a
 * person meets it through, PDFium's, Edit text's and the Word export's.
 *
 * @type {BuildEdge[]}
 */
export const RTL_RECOGNITION = [
  ['packages/kernel/src/ocrRecognise.ts', 'packages/kernel/dist/ocrRecognise.js', 'tsc'],
  ['packages/kernel/src/listMarkers.ts', 'packages/kernel/dist/listMarkers.js', 'tsc'],
  ['packages/kernel/src/ocrTypedLine.ts', 'packages/kernel/dist/ocrTypedLine.js', 'tsc'],
  ['packages/kernel/src/ocrTextLayer.ts', 'packages/kernel/dist/ocrTextLayer.js', 'tsc'],
  ['packages/kernel/src/bidiOrder.ts', 'packages/kernel/dist/bidiOrder.js', 'tsc'],
  ['packages/kernel/src/wordPictures.ts', 'packages/kernel/dist/wordPictures.js', 'tsc'],
  ['packages/kernel/src/textLines.ts', 'packages/kernel/dist/textLines.js', 'tsc'],
  ['packages/kernel/src/pdfiumFfi.ts', 'packages/kernel/dist/pdfiumFfi.js', 'tsc'],
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ['packages/shared/src/index.ts', 'packages/shared/dist/index.js', 'tsc'],
];

/**
 * The application's form of invariant 9's download rule.
 *
 * One module, and it is the only one that matters: `proof:verifieddownload`
 * drives the bootstrap form from source and the application form from `dist`, so
 * a stale build there is the file reporting that the two agree about a version
 * of one of them that nobody compiled.
 *
 * @type {BuildEdge[]}
 */
export const VERIFIED_DOWNLOAD = [
  ['packages/kernel/src/verifiedDownload.ts', 'packages/kernel/dist/verifiedDownload.js', 'tsc'],
];

/**
 * The shell and the compose host `composeHostLive.mjs` runs for real: the
 * composition root that builds the binding, the platform that derives the host's
 * container, the host's entry, and the composer inside it.
 *
 * @type {BuildEdge[]}
 */
export const COMPOSE_HOST_LIVE = [
  ['apps/desktop/src/composition.ts', 'apps/desktop/dist/composition.js', 'tsc'],
  ['apps/desktop/src/engineHostPlatform.ts', 'apps/desktop/dist/engineHostPlatform.js', 'tsc'],
  [
    'packages/kernel/src/host/composeHostEntry.ts',
    'packages/kernel/dist/host/composeHostEntry.js',
    'tsc',
  ],
  ['packages/kernel/src/markdownCompose.ts', 'packages/kernel/dist/markdownCompose.js', 'tsc'],
];

/**
 * The kernel's native object model, which `nativeEngine.mjs` binds for every script that runs the engine in its own
 * process (ADR-0124).
 *
 * @type {readonly BuildEdge[]}
 */
export const NATIVE_ENGINE = [['packages/kernel/src/mupdfRaw.ts', 'packages/kernel/dist/mupdfRaw.js', 'tsc']];

/**
 * What `textToCurves.proof.mjs` runs (ADR-0282): the census the command counts with, the converter's fixed command
 * line, and the native engine both draw and read pages on.
 *
 * @type {BuildEdge[]}
 */
export const TEXT_TO_CURVES = [
  ['packages/kernel/src/keptCensus.ts', 'packages/kernel/dist/keptCensus.js', 'tsc'],
  ['apps/desktop/src/textToCurves.ts', 'apps/desktop/dist/textToCurves.js', 'tsc'],
  ['packages/kernel/src/mupdfRaw.ts', 'packages/kernel/dist/mupdfRaw.js', 'tsc'],
];

/**
 * What `type3Edit.proof.mjs` runs (ADR-0176): PDFium's reading and MuPDF's operator writer, which reaches the
 * numbering, the fonts, the ToUnicode reader and the refusals beneath it. The kernel's whole `src`, so a module the
 * writer imports two steps down is dated too; the contract's encoder; and the native engine MuPDF runs on.
 *
 * @type {BuildEdge[]}
 */
export const TYPE3_EDIT = [
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `lineEndMarks.proof.mjs` runs: the page-text read and the text layer the renderer is handed, and the markup
 * writer, on the native engine. The kernel's whole `src`, for {@link TYPE3_EDIT}'s reason.
 *
 * @type {BuildEdge[]}
 */
export const LINE_END_MARKS = [['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'], ...NATIVE_ENGINE];

/**
 * What `editCatalogue.proof.mjs` runs: PDFium's reading, drawing and page objects, and MuPDF's reading, drawing and
 * writer, through `editExpectations.mjs`. The kernel's whole `src`, for {@link TYPE3_EDIT}'s reason, and the native engine.
 * And the editor's path through `catalogueWrite.mjs` (ADR-0273): the contract's block edit and the shared frame and
 * paragraph helpers.
 *
 * @type {BuildEdge[]}
 */
export const EDIT_CATALOGUE = [
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `editorFidelityFixture.proof.mjs` runs: PDFium's reading and the grouping, through `editorFidelityFixture.mjs`.
 * The kernel's whole `src`, for {@link TYPE3_EDIT}'s reason.
 *
 * @type {BuildEdge[]}
 */
export const EDITOR_FIDELITY_FIXTURE = [['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc']];

/**
 * What `editObject.proof.mjs` runs (ADR-0264 Decision 7): PDFium's listing, reading and grouping, the contract's encoder
 * and neighbour rule, the shared paragraph join, and the MuPDF writers and rasteriser. The kernel's whole `src`, for
 * {@link TYPE3_EDIT}'s reason.
 *
 * @type {BuildEdge[]}
 */
export const EDIT_OBJECT = [
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `editText.proof.mjs` runs: Edit object's edges, and the contract's one builder of what Find & replace and a
 * spelling correction send the writer (`blockReplace.ts`), which its replace-all and spelling cases import.
 *
 * @type {BuildEdge[]}
 */
export const EDIT_TEXT = [...EDIT_OBJECT, ['packages/contract/src/blockReplace.ts', 'packages/contract/dist/blockReplace.js', 'tsc']];

/**
 * What `textSpaces.proof.mjs` runs (ADR-0228's correction of 2026-10-16): the PDFium writer and reading, the grouping,
 * the contract's encoder, the shared paragraph join, and MuPDF's page-text read as the second reader.
 *
 * @type {BuildEdge[]}
 */
export const TEXT_SPACES = [
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `fontCatalogueApart.proof.mjs` reads: the reader a host calls and the in-thread read both the thread and the
 * control run. The thread's entry and where it starts are walked to (`startedByPath`), not listed.
 *
 * @type {BuildEdge[]}
 */
export const FONT_CATALOGUE_APART = [
  ['packages/kernel/src/fontCatalogueApart.ts', 'packages/kernel/dist/fontCatalogueApart.js', 'tsc'],
  ['packages/kernel/src/fontCatalogue.ts', 'packages/kernel/dist/fontCatalogue.js', 'tsc'],
  ['packages/kernel/src/apart.ts', 'packages/kernel/dist/apart.js', 'tsc'],
  ['packages/kernel/src/apartThread.ts', 'packages/kernel/dist/apartThread.js', 'tsc'],
];

/**
 * What `blockFacesCost.mjs` runs: the read on open (`blockFaces.js`) and the modules it opens a page through, across the
 * kernel, over the native engine.
 *
 * @type {BuildEdge[]}
 */
export const BLOCK_FACES_READ = [['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'], ...NATIVE_ENGINE];

/**
 * How every thread that ends is started and answered, which `apartStart.proof.mjs` runs from a child. `apartEntry.js`
 * is started by path from `apart.js`, so the guard walks to it.
 *
 * @type {readonly BuildEdge[]}
 */
export const APART_START = [
  ['packages/kernel/src/apart.ts', 'packages/kernel/dist/apart.js', 'tsc'],
  ['packages/kernel/src/apartThread.ts', 'packages/kernel/dist/apartThread.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
];

/**
 * An edit's face program and a composition, each made in a thread that ends (ADR-0239), measured by
 * `fontWorkApart.proof.mjs` against the same work done in the asking thread.
 *
 * @type {readonly BuildEdge[]}
 */
export const FONT_WORK_APART = [
  ['packages/kernel/src/apart.ts', 'packages/kernel/dist/apart.js', 'tsc'],
  ['packages/kernel/src/apartThread.ts', 'packages/kernel/dist/apartThread.js', 'tsc'],
  ['packages/kernel/src/faceProgram.ts', 'packages/kernel/dist/faceProgram.js', 'tsc'],
  ['packages/kernel/src/faceProgramApart.ts', 'packages/kernel/dist/faceProgramApart.js', 'tsc'],
  ['packages/kernel/src/composeApart.ts', 'packages/kernel/dist/composeApart.js', 'tsc'],
  ['packages/kernel/src/markdownCompose.ts', 'packages/kernel/dist/markdownCompose.js', 'tsc'],
  ['packages/kernel/src/fontCatalogue.ts', 'packages/kernel/dist/fontCatalogue.js', 'tsc'],
  ['packages/kernel/src/composeOutcome.ts', 'packages/kernel/dist/composeOutcome.js', 'tsc'],
  ['packages/kernel/src/textShaping.ts', 'packages/kernel/dist/textShaping.js', 'tsc'],
];

/**
 * The engine hosts' readers and channel schemas, which `hostAnswerSizes.mjs` and `hostSchemaBounds.mjs` measure: the
 * kernel's reads and host channels, the contract's frame and boundary, and the shared types they are built on
 * (ADR-0125).
 *
 * @type {readonly BuildEdge[]}
 */
export const HOST_READS = [
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src', 'packages/contract/dist/index.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
];

/**
 * What `hostFileAnswersLive.mjs` drives: the shell's composition and platform, and the kernel's hosts, client and
 * runtime the file route runs through (ADR-0125) — with the contract and shared packages they are built on.
 *
 * @type {readonly BuildEdge[]}
 */
export const HOST_FILE_ANSWERS_LIVE = [['apps/desktop/src', 'apps/desktop/dist/entry.js', 'tsc'], ...HOST_READS];

/**
 * What `historyPerPdf.mjs` and `historyTodayControl.mjs` measure for ADR-0279: the shell's chat history store and
 * file writer, and the kernel's atomic write, file surface and engine (`mupdfRaw`).
 *
 * @type {readonly BuildEdge[]}
 */
export const HISTORY_STORE = [
  ['apps/desktop/src', 'apps/desktop/dist/entry.js', 'tsc'],
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
];

/**
 * `historyDeleteCost.mjs`: the built history store in `main`, and the rewrite worker it starts from `packages/nodemode`.
 *
 * @type {readonly BuildEdge[]}
 */
export const HISTORY_DELETE = [
  ['apps/desktop/src', 'apps/desktop/dist/historyStore.js', 'tsc'],
  ['packages/nodemode/src', 'packages/nodemode/dist/historyRewriteWorker.js', 'tsc'],
];

/**
 * What `inlineImages.proof.mjs` runs: the shim's inline-image rewrite through the built native binding, and PDFium's
 * edit through the built adapter (ADR-0126).
 *
 * @type {readonly BuildEdge[]}
 */
export const INLINE_IMAGES = [...PDFIUM_ADAPTER, ...NATIVE_ENGINE];

/**
 * What `shimPassword.proof.mjs` runs: the shim's authenticated open through the built native binding, and the writer
 * that builds and serialises its encrypted fixtures (ADR-0171).
 *
 * @type {readonly BuildEdge[]}
 */
export const SHIM_PASSWORD = [
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `rtlText.proof.mjs` draws through: the annotation writer, the executor and the writer that serialises, over the
 * native engine whose layout engine does the ordering and shaping (ADR-0128).
 *
 * @type {readonly BuildEdge[]}
 */
export const RTL_TEXT = [
  ['packages/kernel/src/pageAnnotations.ts', 'packages/kernel/dist/pageAnnotations.js', 'tsc'],
  ['packages/kernel/src/commandSpecs.ts', 'packages/kernel/dist/commandSpecs.js', 'tsc'],
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `rtlDeck.proof.mjs` runs: the page-content read, the slide model and the part writers that turn it into a deck, and
 * the engine that draws the page it reads (ADR-0210, ADR-0128).
 *
 * @type {readonly BuildEdge[]}
 */
export const RTL_DECK = [
  ...PDFIUM_PAGE_CONTENT,
  ['packages/kernel/src/slideModel.ts', 'packages/kernel/dist/slideModel.js', 'tsc'],
  ['packages/kernel/src/slideResolve.ts', 'packages/kernel/dist/slideResolve.js', 'tsc'],
  ['packages/kernel/src/pageContentAssemble.ts', 'packages/kernel/dist/pageContentAssemble.js', 'tsc'],
  ['packages/kernel/src/presentationDocument.ts', 'packages/kernel/dist/presentationDocument.js', 'tsc'],
  ['packages/kernel/src/ooxmlPackage.ts', 'packages/kernel/dist/ooxmlPackage.js', 'tsc'],
  ...RTL_TEXT,
];

/**
 * What `pdfLibProtected.proof.mjs` runs: the writer that serialises and protects, the protection's composer, the
 * kernel's own pdf-lib execution beside a session, the routing it dispatches through, and the native engine (ADR-0220).
 *
 * @type {readonly BuildEdge[]}
 */
export const PDF_LIB_PROTECTED = [
  ['packages/kernel/src/documentProtection.ts', 'packages/kernel/dist/documentProtection.js', 'tsc'],
  ['packages/kernel/src/protectionRefusal.ts', 'packages/kernel/dist/protectionRefusal.js', 'tsc'],
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ['packages/kernel/src/localEngine.ts', 'packages/kernel/dist/localEngine.js', 'tsc'],
  ['packages/kernel/src/pdfLibWriter.ts', 'packages/kernel/dist/pdfLibWriter.js', 'tsc'],
  ['packages/kernel/src/commandSpecs.ts', 'packages/kernel/dist/commandSpecs.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `wordPictures.proof.mjs` exports through: the composer the MuPDF host runs, the part writer, the one reader of
 * MuPDF's structured text, and the native engine they draw with (ADR-0072's amendment of 2026-10-01).
 *
 * @type {readonly BuildEdge[]}
 */
export const WORD_PICTURES = [
  ['packages/kernel/src/wordPictures.ts', 'packages/kernel/dist/wordPictures.js', 'tsc'],
  ['packages/kernel/src/wordDocument.ts', 'packages/kernel/dist/wordDocument.js', 'tsc'],
  ['packages/kernel/src/textStructure.ts', 'packages/kernel/dist/textStructure.js', 'tsc'],
  // AND THE WRITER the proof opens its documents through, which it imports directly (SSSSSSS-2). `engineSeam.js` is
  // named in a JSDoc type only, which loads nothing, so it is not an edge.
  ['packages/kernel/src/mupdfWriter.ts', 'packages/kernel/dist/mupdfWriter.js', 'tsc'],
  ...NATIVE_ENGINE,
];

/**
 * What `readerDispose.proof.mjs` runs: the shipped reader channel and the surfaces that create its pipe, its stop event
 * and its thread, and the reader thread itself.
 *
 * @type {readonly BuildEdge[]}
 */
export const READER_DISPOSE = [
  ['apps/desktop/src/engineReaderChannel.ts', 'apps/desktop/dist/engineReaderChannel.js', 'tsc'],
  ['apps/desktop/src/readerHostSurface.ts', 'apps/desktop/dist/readerHostSurface.js', 'tsc'],
  ['apps/desktop/src/win32PipeSurface.ts', 'apps/desktop/dist/win32PipeSurface.js', 'tsc'],
  ['apps/desktop/src/enginePipeFactory.ts', 'apps/desktop/dist/enginePipeFactory.js', 'tsc'],
  ['packages/nodemode/src/readerWorker.ts', 'packages/nodemode/dist/readerWorker.js', 'tsc'],
];

/**
 * What `hostHardening.proof.mjs` runs: the shipped surfaces that create the engine host's pipe, its DACL and its job,
 * and the classifier that names what the job must carry.
 *
 * @type {readonly BuildEdge[]}
 */
export const HOST_HARDENING = [
  ['apps/desktop/src/win32PipeSurface.ts', 'apps/desktop/dist/win32PipeSurface.js', 'tsc'],
  ['apps/desktop/src/enginePipeFactory.ts', 'apps/desktop/dist/enginePipeFactory.js', 'tsc'],
  ['apps/desktop/src/hostDacl.ts', 'apps/desktop/dist/hostDacl.js', 'tsc'],
  ['apps/desktop/src/win32HostSurface.ts', 'apps/desktop/dist/win32HostSurface.js', 'tsc'],
  ['packages/kernel/src/host/containment.ts', 'packages/kernel/dist/host/containment.js', 'tsc'],
];

/**
 * What `shippedModules.proof.mjs` walks: every `dist/` the package takes modules from — the desktop's and the four
 * workspace packages' it ships beside it (decision E).
 *
 * @type {readonly BuildEdge[]}
 */
export const SHIPPED_MODULES = [
  ...HOST_FILE_ANSWERS_LIVE,
  ['packages/nodemode/src', 'packages/nodemode/dist/index.js', 'tsc'],
];

/**
 * The declarations `contract.proof.mjs`' probes are compiled against.
 *
 * Its probes name `ContractHandlers`, `ContractClient`, `Command` and
 * `CommandOfKind`, all of which the barrel re-exports from these two modules —
 * so the pair is what a probe's `import type` actually resolves to, and a `dist`
 * older than either makes the whole file a confident statement about a contract
 * that has been superseded.
 *
 * **The `.d.ts` rather than the `.js`, which is the difference from every other
 * edge here.** Nothing in this proof executes contract code: `tsc` type-checks
 * against declarations and never loads a module. An edge naming the JavaScript
 * would be watching an artefact this proof does not read, which is the shape
 * that reports the reassuring answer.
 *
 * @type {BuildEdge[]}
 */
export const CONTRACT_TYPES = [
  ['packages/contract/src/channels.ts', 'packages/contract/dist/channels.d.ts', 'tsc'],
  ['packages/contract/src/commands.ts', 'packages/contract/dist/commands.d.ts', 'tsc'],
];

/**
 * What `ocrModels.proof.mjs` reads: the BUILT language enum, executed, which {@link CONTRACT_TYPES}' declarations do
 * not watch (SSSSSSS-2): a change to `schemas.ts` alone left its `.js` stale with the guard quiet.
 *
 * @type {BuildEdge[]}
 */
export const OCR_MODELS = [['packages/contract/src/schemas.ts', 'packages/contract/dist/schemas.js', 'tsc']];

/**
 * `packages/shared`'s barrel, for an instrument that reads geometry through it.
 *
 * A directory source rather than the one module, because the barrel re-exports
 * and an edit two files away is the change a named file would miss.
 *
 * @type {BuildEdge[]}
 */
export const SHARED_INDEX = [
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
];

/**
 * Which sources a proof reads **through a build** rather than through an import.
 *
 * ## Why this map exists, and it is not a convenience (finding PPPPP-2)
 *
 * `affectedProofs.mjs` answers *which proofs does this change reach* by walking
 * `import` specifiers. Asked about `packages/ui/src/App.tsx`, about
 * `renderPage.ts`, about `main.tsx` and about `apps/desktop/src/windowPolicy.ts`
 * — the file `proof:rendererpolicy` exists to check — it returned an **empty
 * list for every one**, with its positive control passing and `examined: 90`
 * correct. The instrument could see; it was looking at the wrong kind of edge.
 *
 * A proof that spawns Electron and reads `apps/desktop/dist/` depends on a
 * source tree through the **build**, and a build is not an import. That is X-1's
 * axis again — pattern, root, state — where the root is a *kind of dependency*
 * rather than a directory, and the answer it produced was the reassuring one:
 * an empty list reads as *nothing to run*.
 *
 * ## Why it lives HERE and not in the instrument that consumes it
 *
 * The edges were already written down, twice, as {@link refuseStaleBuild}'s pair
 * lists — which is the same fact, since a proof declares a pair exactly when its
 * output depends on that source. A third copy inside `affectedProofs.mjs` would
 * be a second opinion about what a proof reads, agreeing with these until the day
 * somebody added a pair to one and not the other (B3a).
 *
 * So the pairs are declared once, above; the freshness guard takes the artefact
 * side and the advisor takes the source side. Neither can drift from the other,
 * because there is no other.
 *
 * @type {Record<string, readonly BuildEdge[]>}
 */
export const ARTEFACT_EDGES = {
  'proof:rendererpolicy': [...RENDERER_POLICY_DECLARATION, ...RENDERER_POLICY_RUNTIME],
  'proof:canvaspixels': CANVAS_PIXELS_RUNTIME,
  // THE THIRD, MISSING FOR AS LONG AS `renderGeometry.proof.mjs` HAS EXISTED.
  // It calls `refuseStaleBuild` with `CANVAS_PIXELS_RUNTIME` — the same edges,
  // for the same reason — and had no entry here, so `stepOrder.mjs` could not
  // order it after the build. Measured 2026-09-06 in a full `npm run local`: it
  // ran at 1.2s against a build that finished at 34.0s and refused, correctly,
  // as stale.
  //
  // The map is what the ordering derives from, and this map is HAND-KEPT while
  // the failure it must catch is an OMISSION from it — audit item 4c in the
  // direction the rule warns about, since a derived extent tracks growth and
  // agrees with any shrink. So an entry added here is not the fix; the anchor
  // in `buildFreshness.proof.mjs` is, and it comes from the set of proofs that
  // IMPORT `refuseStaleBuild`, which an omission here cannot reach.
  'proof:rendergeometry': CANVAS_PIXELS_RUNTIME,
  // THE FOURTH, and it is the anchor above working rather than a reader
  // remembering: `proof:pdfiumadapter` was registered with its refuseStaleBuild
  // call and without this entry, and `buildFreshness.proof.mjs` named it on its
  // first run — from the set of proofs that IMPORT the guard, which no omission
  // here can reach.
  'proof:pdfiumadapter': PDFIUM_ADAPTER,
  // The command proof drives the ROUTING above the same adapter, so its edges
  // are the adapter's plus the two modules that dispatch to it and the table
  // that says they should.
  'proof:pdfiumcommand': PDFIUM_COMMAND,
  'proof:pdfiumreadback': PDFIUM_READ_BACK,
  // The object commands read the same built modules through the same routing,
  // so the same edges: the adapter, the two that dispatch to it, and the table
  // that says they should.
  // The page-content read (ADR-0210): the adapter and the channels module its image budget comes from.
  'proof:pdfiumcontent': PDFIUM_PAGE_CONTENT,
  // The fidelity proof drives the same built adapter, and reads pixels rather
  // than text: it is the guard that an edit does not silently redraw the page.
  'proof:editfidelity': PDFIUM_ADAPTER,
  // ADR-0282's proof, the pairs it declares at its own guard call: the census, the converter's command line and the
  // engine. Missing on its first push, and named by `buildFreshness.proof.mjs`' anchor on Guards (run 41342201551).
  'proof:texttocurves': TEXT_TO_CURVES,
  // THE ENGINE'S OBJECT MODEL TOO, on this and the two below, since ADR-0124 moved them onto `dist/mupdfRaw.js`:
  // every one of them imported it directly with only the parser declared, so a change to the binding alone left the
  // guard quiet about the file every page read goes through.
  'proof:lineagreement': [...TEXT_STRUCTURE, ...NATIVE_ENGINE],
  // The bounds instrument reads the same built parser and had no edge until
  // CCCCCC-4, which is what made the requirement derive from the scripts that
  // import a build rather than from the ones that already call the guard.
  'proof:textbounds': [...TEXT_STRUCTURE, ...NATIVE_ENGINE],
  // THE SIXTH, and the anchor named it on its first run again — registered with
  // its `refuseStaleBuild` call and without this entry, exactly as
  // `proof:pdfiumadapter` was. It reads the built parser AND the built rule
  // that classifies a parsed page — two sources, because a change to the rule
  // alone would otherwise leave the guard quiet about the file the proof is
  // most about.
  'proof:scannedpages': [...TEXT_STRUCTURE, ...PAGE_KIND, ...NATIVE_ENGINE],
  // The language set it ties the provisioning table to is the BUILT enum, so a
  // stale build would compare against yesterday's languages.
  'proof:ocrmodels': OCR_MODELS,
  // The recognition adapter, which this proof drives against the real engine.
  // Registered WITH its entry rather than after the anchor named it, which is
  // the first time that has happened — the four before it were each found by
  // `buildFreshness.proof.mjs` reading the set of proofs that import the guard.
  'proof:ocrrecognise': OCR_RECOGNISE,
  // ADR-0233's scanned table, read with real recognition. Registered with its entry.
  'proof:scantable': SCAN_TABLE,
  // A bulleted scan, read with real recognition (2026-12-19). Registered with its entry.
  'proof:scanbullets': SCAN_BULLETS,
  // Hebrew and Arabic as a recognition writes them, read by PDFium (ADR-0301). Registered with its entry.
  'proof:rtlrecognition': RTL_RECOGNITION,
  // THE EIGHTH, and the first found by READING the scan rather than by the scan:
  // it imports the bare specifier `@monstera/kernel`, which resolves to `dist`
  // through the exports map, where `IMPORTS_A_BUILD` looks for a `/dist/` path.
  // So the importers case could not see it and the callers case had nothing to
  // require. A blind spot in a scan, named where the next reader meets it.
  'proof:verifieddownload': VERIFIED_DOWNLOAD,
  // THE COMPOSE HOST, run for real against the built shell (D9's Markdown row).
  'proof:composehost': COMPOSE_HOST_LIVE,
  'proof:hostfileanswers': HOST_FILE_ANSWERS_LIVE,
  // ADR-0126's proof, which reads two built engines. It called the guard from its first commit and had no entry here
  // until `proof:buildfreshness` named it — the anchor working, one range late.
  'proof:inlineimages': INLINE_IMAGES,
  // PDFium's reading and MuPDF's operator writer, end to end on a Type 3 page (ADR-0176).
  'proof:type3edit': TYPE3_EDIT,
  // A whole line marked from its two ends covers its first glyph to its last on every font kind (cloud run 18, F1).
  'proof:lineendmarks': LINE_END_MARKS,
  // The page Edit text's fidelity case opens and its blocks, held to the reading PDFium and the grouping make (cloud run 19).
  'proof:editorfidelityfixture': EDITOR_FIDELITY_FIXTURE,
  // ADR-0228's correction: two spaces written by PDFium, read back by the editor and by MuPDF.
  'proof:textspaces': TEXT_SPACES,
  // A HOST'S FONT CATALOGUE, read in a thread that ends, against the in-thread read that keeps HarfBuzz's memory.
  'proof:fontcatalogueapart': FONT_CATALOGUE_APART,
  // ADR-0239: an edit's face program and a composition made apart. Registered with its entry.
  'proof:fontworkapart': FONT_WORK_APART,
  'proof:apartstart': APART_START,
  // ADR-0264: every Edit object edit on every object of the brochure and the repository's fixtures, PDFium reading and
  // MuPDF writing. (The line here named ADR-0240's drawn-object proof, removed with Edit object on 2026-10-21.)
  'proof:editobject': EDIT_OBJECT,
  // EDIT TEXT'S WRITER on every block (ADR-0266): the same reading, grouping, encoder and MuPDF writer, and the route.
  'proof:edittext': EDIT_TEXT,
  'proof:editcatalogue': EDIT_CATALOGUE,
  'proof:shimpassword': SHIM_PASSWORD,
  // THE WORD EXPORT'S PICTURES, read back by a zip reader and a PNG decoder that are not the writer's.
  'proof:wordpictures': WORD_PICTURES,
  // HEBREW AND ARABIC IN TEXT MARKS, read back by pdf.js after MuPDF's bake (ADR-0128).
  'proof:rtltext': RTL_TEXT,
  // THE EDITABLE DECK'S HEBREW AND ARABIC, through the real read and the slide model (ADR-0210).
  'proof:rtldeck': RTL_DECK,
  // A pdf-lib command on a protected document, read back by the WASM build of MuPDF (ADR-0220).
  'proof:pdflibprotected': PDF_LIB_PROTECTED,
  // THE READER CHANNEL'S TEARDOWN on the shipped thread, which used to abort the process when it terminated it.
  'proof:readerdispose': READER_DISPOSE,
  // DELETE'S REWRITE ON THE SHIPPED WORKER, with saves landing while it reads (HHHHHHHHH-11).
  'proof:historyrewritebuilt': HISTORY_DELETE,
  // THE ENGINE HOST'S WIN32 HARDENING on the shipped surfaces (the code review of 2026-10-03).
  'proof:hosthardening': HOST_HARDENING,
  // THE PACKAGE'S MODULE CLOSURE, walked over the built `dist/`s it takes modules from (decision E).
  'proof:shippedmodules': SHIPPED_MODULES,
  // THE COMPILE-FAIL PROOF, whose probes `import type … from '@monstera/contract'`
  // and are compiled by a spawned `tsc`. That import resolves to the package's
  // built declarations, so this proof reads the same artefact every other entry
  // here does — it simply reads it through a compiler instead of through
  // `import`.
  //
  // It had NO entry until 2026-09-09 and no `refuseStaleBuild` call either,
  // which cost twice. A stale `dist` made every case assert about a previous
  // contract while reporting on this one; and `affectedProofs.mjs` could not
  // name it for a contract change, because the walk it does is over import
  // specifiers and this script imports nothing from the package it tests. The
  // second cost is the one that was met — a channel added, the proof red, and
  // the sweep's affected list silent.
  'proof:contract': CONTRACT_TYPES,
};

/**
 * The source paths a proof reads through a build, or an empty list.
 *
 * @param {string} proof a `proof:*` script name
 * @returns {readonly string[]} repo-relative, forward slashes
 */
export function builtSourcesFor(proof) {
  return (ARTEFACT_EDGES[proof] ?? []).map(([source]) => source);
}

/**
 * The kernel modules `roleMainService.mjs` measures.
 *
 * Not in {@link ARTEFACT_EDGES}: that map answers *which proof reads which
 * build* for `affectedProofs.mjs`, and these three lists belong to scripts that
 * are not proofs. Same rule, different question.
 *
 * @type {BuildEdge[]}
 */
export const ROLE_MAIN_SERVICE = [
  ['packages/kernel/src/documentService.ts', 'packages/kernel/dist/documentService.js', 'tsc'],
  // The supervisor too: it holds the only mint of the capability this role
  // uses, and a stale build answers confidently about a previous one.
  ['apps/desktop/src/engineSessions.ts', 'apps/desktop/dist/engineSessions.js', 'tsc'],
];

/**
 * The modules `roleMupdfHost.mjs`'s `--host` cell drives.
 *
 * @type {BuildEdge[]}
 */
export const ROLE_MUPDF_HOST = [
  ['packages/kernel/src/host/hostEntry.ts', 'packages/kernel/dist/host/hostEntry.js', 'tsc'],
  [
    'apps/desktop/src/engineHostConnection.ts',
    'apps/desktop/dist/engineHostConnection.js',
    'tsc',
  ],
  // THE MEMORY SAMPLER the connection starts for the host (ADR-0023 §3, corrected 2026-10-03): its surface, and the
  // worker it loads by path.
  ['apps/desktop/src/memorySamplerSurface.ts', 'apps/desktop/dist/memorySamplerSurface.js', 'tsc'],
  ['packages/nodemode/src/memorySamplerWorker.ts', 'packages/nodemode/dist/memorySamplerWorker.js', 'tsc'],
];

/**
 * The shared contrast formula `tokenContrast.mjs` evaluates the token file with, and the turning rule it sweeps the
 * lights through (ADR-0114). Both are read through the package's barrel; a stale `lights.js` beside a fresh
 * `colour.js` would sweep the previous rule's colours and report on them as today's.
 *
 * @type {BuildEdge[]}
 */
export const TOKEN_CONTRAST = [
  ['packages/shared/src/colour.ts', 'packages/shared/dist/colour.js', 'tsc'],
  ['packages/shared/src/lights.ts', 'packages/shared/dist/lights.js', 'tsc'],
];

/**
 * What `scripts/launch.mjs` hands Electron, and where each half comes from.
 *
 * ## Why the launcher takes this guard at all
 *
 * Every other caller here is an instrument, and the argument for them is that a
 * stale artefact answers a probe confidently about the previous build. The
 * launcher's version of that is worse rather than milder: a person runs it,
 * sees the last build's behaviour, and has no probe output to compare against —
 * the only observable is a window, which looks identical either way. A
 * developer who edits a file and reaches for the run command is the exact HH-6
 * shape with the diagnostic removed.
 *
 * ## The sources are TREES, and that is the difference from the proof lists
 *
 * A proof reads a named artefact and declares the one or two files it is about.
 * The launcher loads the whole application, so naming `entry.ts` would be a
 * guard that passes whenever the edit landed in a sibling — which is nearly
 * always. The tsc pairs are therefore package source trees, and the compiler
 * arbitrates whenever a timestamp moved without content changing.
 *
 * Five projects, not one: `tsc --build --dry` is only consulted for a pair
 * whose mtime comparison already failed, so a stale `shared` build is invisible
 * to a pair anchored on `apps/desktop/src`. One pair per project is what makes
 * the compiler reachable from wherever the edit landed.
 *
 * ## The stated limit
 *
 * `packages/shared` and `packages/contract` are inputs to the **renderer
 * bundle** as well, and the bundled pair below is anchored on `packages/ui/src`
 * alone. Editing shared and rebuilding nothing is caught by shared's own tsc
 * pair, so the launch still refuses — but it refuses naming tsc, and the
 * renderer bundle is stale for a reason this list does not say out loud. The
 * existing renderer pair lists have the same shape, and widening them is one
 * change across all of them rather than a special case here.
 *
 * @type {BuildEdge[]}
 */
export const SHELL_LAUNCH = [
  ['apps/desktop/src', 'apps/desktop/dist/entry.js', 'tsc'],
  ['packages/kernel/src', 'packages/kernel/dist/index.js', 'tsc'],
  ['packages/contract/src', 'packages/contract/dist/index.js', 'tsc'],
  ['packages/shared/src', 'packages/shared/dist/index.js', 'tsc'],
  ['packages/nodemode/src', 'packages/nodemode/dist/index.js', 'tsc'],
  ['apps/desktop/src/preload.ts', 'apps/desktop/dist/preload.cjs', 'bundler'],
  ['packages/ui/src', 'apps/desktop/dist/renderer/index.html', 'bundler'],
];

/**
 * The newest mtime at `path`, walking it if it is a directory.
 *
 * `dist` and `node_modules` are skipped: the first is the artefact side of the
 * comparison and would make every tree newer than its own output, and the
 * second is not source.
 *
 * @param {string} path
 * @returns {number}
 */
export function newestMtime(path) {
  const newest = newestFileMtime(path);
  // AN EMPTY WALK IS A BROKEN LOOKUP, NOT A FRESH BUILD (finding KKKKK-2).
  //
  // `statSync` is loud about a path that does not exist. What is silent is
  // a directory that EXISTS and yields nothing — every entry skipped as
  // `node_modules`, `dist`, `.git` or a test, or simply empty. This used to
  // return 0, and 0 never exceeds an artefact's timestamp, so the pair passed.
  // The reassuring answer here is *the build is current*, and an exclusion list
  // that grew until it swallowed a whole tree would produce it on every run
  // while the guard reported nothing wrong.
  //
  // Latent when it was found — `packages/ui/src` holds plenty of ordinary files
  // — and closed anyway, because the skip list is the thing that gets widened
  // and this is the check two proofs now trust before reading a bundle.
  //
  // **THE ROOT'S QUESTION, NEVER A SUBDIRECTORY'S.** It was asked at every level
  // of the walk, so one empty folder anywhere under a source tree — which git
  // never carries, and a working tree acquires whenever a tool empties one —
  // stopped every proof that checks freshness, while the tree around it held
  // hundreds of datable files. An empty subdirectory contributes nothing to
  // "the newest source", which is the true answer for it.
  if (newest === 0) {
    throw new Error(
      `${path} contains no file this walk can date. Everything under it was skipped as ` +
        `node_modules, dist, .git or a test, or the directory is empty.\n` +
        `That is a broken lookup, not a current build: a walk returning nothing compares as ` +
        `"not newer than the artefact", so the freshness check would pass without having ` +
        `looked at anything. Point it at a directory that holds source, or narrow the skip ` +
        `list back.`,
    );
  }
  return newest;
}

/**
 * {@link newestMtime}'s walk: the newest file's mtime at or under `path`, and 0 where
 * there is none — which only the root may refuse.
 *
 * @param {string} path
 * @returns {number}
 */
function newestFileMtime(path) {
  const entry = statSync(path);
  if (!entry.isDirectory()) return entry.mtimeMs;

  // FILES ONLY — a directory's own mtime is not seeded here, and it is a second
  // route to the same false alarm rather than the same one. A directory's
  // timestamp moves when a file is CREATED IN or REMOVED FROM it, so a new test
  // bumps the tree even with the test itself excluded below; editing one does
  // not. Measured 2026-08-29 by restoring the seed: `touch` on an existing test
  // passes, and creating `__scratch_probe.test.ts` stops the proof dead.
  let newest = 0;
  for (const name of readdirSync(path)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
    // A TEST IS NOT AN INPUT TO THE BUNDLE, and including one makes this guard
    // fire for an edit that cannot change the artefact. Measured 2026-08-29 by
    // disabling this line: build, `touch renderPage.test.ts`, and the proof
    // stops dead on a build that is current. A guard that cries wolf is one
    // somebody turns off, which would cost the real staleness it was added for.
    if (/\.test\.tsx?$/u.test(name)) continue;
    const at = newestFileMtime(join(path, name));
    if (at > newest) newest = at;
  }
  return newest;
}

/**
 * Refuses to run against a build older than the source it was made from.
 *
 * ## The one failure a positive control cannot catch
 *
 * A proof that drives the running shell produces the strongest evidence this
 * repository has. It is also evidence about **whatever was built**, and a stale
 * artefact answers every probe confidently and correctly about the previous
 * version. `CLAUDE.md` names this exactly: a stale answer contains the
 * known-present anchor too, so no amount of "locate something you know is there"
 * separates it.
 *
 * The gap is not hypothetical and it has a specific shape. `npm run build` is
 * `typecheck` **plus** `build:preload` **plus** `build:renderer`; `npm run
 * typecheck` alone is what the Commands section shows and what habit reaches
 * for. Editing `preload.ts` and running only `typecheck` leaves `preload.cjs`
 * untouched — the bridge still loads, every case still passes, and they pass
 * about the old preload (finding HH-6).
 *
 * ## Freshness, compared the only way that means anything
 *
 * Source must not be **strictly newer** than the artefact built from it. Ties
 * pass: a build completing inside one filesystem timestamp tick is not evidence
 * of staleness, and a check that fails on granularity is a check someone turns
 * off.
 *
 * A missing artefact is reported as missing rather than as fresh — "could not
 * compare" must not read as "compared and agreed".
 *
 * ## A source may be a DIRECTORY, and the renderer bundle is why
 *
 * `preload.cjs` has one source file. The Vite bundle has a tree — every module
 * reachable from `main.tsx` — so its freshness is decided by the newest file
 * under it, not by one path somebody picked. Naming a single file there would be
 * a guard that passes whenever the edit happened to land in a sibling.
 *
 * ## `expected` is an anchor, and it is per CALL SITE rather than per caller
 *
 * `rendererPolicy.proof.mjs` alone has two, and that is deliberate: its string
 * half runs on every machine and reads `windowPolicy.js` alone, so demanding a
 * preload there would fail every runner that installs nothing. A single count
 * inside this function would therefore be wrong for one of them.
 *
 * The literal exists because the list is **hand-kept and the danger runs toward
 * growth** (rule 4c): the failure is an artefact arriving with nobody adding a
 * row, which is finding GGGGG-1 — two cases began reading the Vite bundle and
 * the list did not follow. A count derived from `pairs.length` agrees with any
 * list, including the one that is missing an entry.
 *
 * @param {string} repoRoot absolute path to the repository root
 * @param {readonly BuildEdge[]} pairs `[source, artefact, producer]`,
 *   both repo-relative. A directory source is walked; a file source is read.
 * @param {number} expected how many pairs this call site declares.
 * @param {{ compilerOwes?: (repoRoot: string) => readonly string[] | null }} [options]
 *   `compilerOwes` — the projects tsc would build, by directory, or `null` where it could not answer — is injected so
 *   the escape hatch can be exercised in both directions. A fixture tree is not a TypeScript solution, so the real one
 *   answers *no* there for a reason that has nothing to do with the case — which would leave the hatch untested
 *   rather than tested.
 * @returns {void}
 */
export function refuseStaleBuild(repoRoot, pairs, expected, options = {}) {
  const askCompiler = options.compilerOwes ?? typescriptOwes;
  if (pairs.length !== expected) {
    throw new Error(
      `refuseStaleBuild received ${String(pairs.length)} pair(s) where the call site declares ` +
        `${String(expected)}. Raise the literal in the same edit that adds a pair; if you are ` +
        `removing one, say why in the commit.`,
    );
  }
  // AND EVERY MODULE THOSE REACH, imported or started by path, found rather than listed (IIIIIIII-3; GGGGGGGG-7 and
  // HHHHHHHH-7 for the threads): see `reachedFrom`.
  const named = new Set(pairs.map(([, artefact]) => artefact));
  const started = reachedFrom(
    repoRoot,
    pairs.filter(([, , producer]) => producer === 'tsc').map(([, artefact]) => artefact),
  )
    .filter(({ artefact }) => !named.has(artefact))
    .map(({ source, artefact }) => /** @type {BuildEdge} */ ([source, artefact, 'tsc']));
  for (const [source, artefact, producer] of [...pairs, ...started]) {
    const sourcePath = join(repoRoot, source);
    const artefactPath = join(repoRoot, artefact);
    if (!existsSync(artefactPath)) {
      throw new Error(
        `${artefact} does not exist. Run \`npm run build\` — which is \`typecheck\` plus ` +
          `\`build:preload\` plus \`build:renderer\`, and not \`typecheck\` alone.`,
      );
    }
    const sourceAt = newestMtime(sourcePath);
    const artefactAt = statSync(artefactPath).mtimeMs;
    if (sourceAt <= artefactAt) continue;

    // THE MTIME SAID STALE. ASK WHETHER IT IS.
    //
    // A newer source is not evidence that the output is old. A checkout, a
    // `git stash pop` and a formatter rewriting a file identically all move a
    // timestamp without changing content, and `tsc --build` correctly leaves
    // the output alone — after which this comparison reddens on a tree that is
    // current, and the documented answer was `--force`, which is a rebuild
    // somebody performs to satisfy a check rather than to fix anything.
    //
    // **The authority on whether tsc's output is current is tsc** (B3a). It is
    // asked once per process and only when the cheap comparison has already
    // said no, so the ordinary path costs nothing.
    //
    // Only for `tsc` pairs, and the producer is DECLARED rather than inferred
    // from the extension: esbuild and Vite rewrite their outputs on every run,
    // so for a bundled pair the timestamps are the whole truth and tsc's answer
    // is about a different build.
    // ASKED ABOUT THIS PAIR'S OWN PROJECT: another project being owed says nothing about this artefact.
    const owed = producer === 'tsc' ? askCompiler(repoRoot) : null;
    if (owed !== null && !owed.includes(projectOf(artefact))) continue;

    throw new Error(
      // "This proof" until 2026-09-08, when the launcher became a caller and
      // the noun stopped being true: a person reading this is not running a
      // proof, and being told their cases would pass is one more thing to
      // decode before the instruction. The sentence says what happens instead.
      `${artefact} is OLDER than ${source}, so what runs next would be the PREVIOUS build — ` +
        `every check passing, and every window showing, the shell as it was.\n  ` +
        `${source}: ${new Date(sourceAt).toISOString()}\n  ` +
        `${artefact}: ${new Date(artefactAt).toISOString()}\n` +
        `Run \`npm run build\` — \`npm run typecheck\` produces neither the preload bundle nor ` +
        `the renderer bundle, and those are ${producer === 'tsc' ? 'not' : ''} what this pair ` +
        `is.\n` +
        `${
          producer === 'tsc'
            ? owed === null
              ? 'tsc was asked directly and could not answer, so the timestamps decide.'
              : `tsc was asked directly and says a build IS owed for ${owed.map((project) => project || '(the root)').join(', ')}, ` +
                'so this is real staleness rather than a timestamp that moved on its own.'
            : 'A bundled artefact is rewritten on every build, so its timestamp is the whole ' +
              'truth and there is nothing else to consult.'
        }`,
    );
  }
}

/** A relative import or re-export in a source, by its `.js` specifier as this repository writes them. */
const RELATIVE_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*)['"](\.{1,2}\/[\w./-]+)\.js['"]/gu;

/** A module started by path: a thread's entry, which nothing imports. */
const STARTED_BY_PATH = /new URL\(\s*['"](\.{1,2}\/[\w./-]+)\.js['"]\s*,\s*import\.meta\.url\s*\)/gu;

/**
 * Every module that the built modules `artefacts` reach and START BY PATH, each as the pair that dates it: a thread's
 * entry is named by `new URL('./x.js', import.meta.url)` and imported by nothing, so no edge list derived from imports
 * names it, and three commits added one to a list by hand after a proof ran a stale worker (GGGGGGGG-7, HHHHHHHH-7).
 *
 * ## The walk reads SOURCES
 *
 * `packages/name/dist/x.js` is read as `packages/name/src/x.ts` (or `.tsx`), and its relative imports are followed
 * there. Guards builds nothing, and a walk of a missing tree finds nothing, which is the answer hoped for (item 4b);
 * a source is what the built file was compiled from, so it names the same modules. A built path with no source beside
 * it (a bundle, a directory edge's `index.js` whose source is not a file) is not walked.
 *
 * {@link reachedFrom} answers every module the same walk reaches; this answers the thread entries alone, which is what
 * the proof's control about threads asks.
 *
 * @param {string} repoRoot
 * @param {readonly string[]} artefacts repo-relative built modules, `packages/name/dist/…js`
 * @returns {{ source: string, artefact: string }[]}
 */
export function startedByPath(repoRoot, artefacts) {
  return walkBuilt(repoRoot, artefacts).started;
}

/**
 * Every built module that the built modules `artefacts` reach — by a relative import, a re-export, a dynamic import, or
 * a thread started by path — each as the pair that dates it (IIIIIIII-3).
 *
 * The hand-kept lists named the modules a proof reaches and missed some: three commits in one range each repaired one
 * after a proof ran stale (`bc4a46a7`, `1121a81e`, `d8782000`). Item 4c's direction rule decides where the count comes
 * from: a list missing a module is the SHRINK the derivation has to catch, and a walk from the listed modules sees the
 * module the list forgot. The lists stay as the walk's roots and the proofs' declared counts; what they reach is
 * derived. A proof's own direct imports are held to its list by `buildFreshness.proof.mjs`' import check.
 *
 * @param {string} repoRoot
 * @param {readonly string[]} artefacts
 * @returns {{ source: string, artefact: string }[]}
 */
export function reachedFrom(repoRoot, artefacts) {
  const { reached } = walkBuilt(repoRoot, artefacts);
  return reached;
}

/**
 * The one walk over built modules, read as their sources.
 *
 * @param {string} repoRoot
 * @param {readonly string[]} artefacts
 * @returns {{ reached: { source: string, artefact: string }[], started: { source: string, artefact: string }[] }}
 */
function walkBuilt(repoRoot, artefacts) {
  /** @param {string} built */
  const sourceOf = (built) => {
    if (!/^(?:packages|apps)\/[\w-]+\/dist\/.+\.js$/u.test(built)) return undefined;
    const stem = built.replace(/\/dist\//u, '/src/').replace(/\.js$/u, '');
    return ['.ts', '.tsx'].map((extension) => `${stem}${extension}`).find((path) => existsSync(join(repoRoot, path)));
  };
  /** @type {Map<string, string>} built module to its source, every one the walk read */
  const read = new Map();
  /** @type {Map<string, string>} */
  const started = new Map();
  const queue = [...artefacts];
  for (let built = queue.pop(); built !== undefined; built = queue.pop()) {
    const source = sourceOf(built);
    if (source === undefined || read.has(built)) continue;
    read.set(built, source);
    const text = readFileSync(join(repoRoot, source), 'utf8');
    const at = (/** @type {string} */ specifier) => posix.join(posix.dirname(built), `${specifier}.js`);
    for (const match of text.matchAll(RELATIVE_IMPORT)) queue.push(at(match[1] ?? ''));
    for (const match of text.matchAll(STARTED_BY_PATH)) {
      const entry = at(match[1] ?? '');
      const entrySource = sourceOf(entry);
      if (entrySource !== undefined) started.set(entry, entrySource);
      queue.push(entry);
    }
  }
  return {
    reached: [...read].map(([artefact, source]) => ({ source, artefact })),
    started: [...started].map(([artefact, source]) => ({ source, artefact })),
  };
}

/**
 * The projects `tsc --build` would rebuild, by their directory relative to the root (`''` for the root's own), memoised
 * per process; `null` where the question was not answered.
 *
 * `--dry` reports one line per project, naming its `tsconfig.json`, and never writes. A project is owed unless its line
 * says it is up to date. It was one answer for the whole tree until 2026-10-16, so a stale `packages/testing` refused
 * every walk with a message naming `packages/kernel`, whose output was current and whose mtime merely trailed its
 * sources because an unchanged emit is not rewritten (KKKKKKKK-6, and again in this session). A pair now asks about
 * its own project, and a refusal names the projects tsc named.
 *
 * A failure to run it is NOT fresh. `npx` missing, a config error, a non-zero exit, a line naming no project — every one
 * of them means the question was not answered, and the caller falls back to the timestamp comparison it already made,
 * which is the conservative direction.
 *
 * @param {string} repoRoot
 * @returns {readonly string[] | null}
 */
function typescriptOwes(repoRoot) {
  if (tscOwes !== undefined) return tscOwes;
  // THE PINNED COMPILER BY PATH, not `npx tsc` through a shell. Two reasons and
  // both are this repository's own rules: PATH deciding which binary answers a
  // question is invariant 23's objection to a filename selecting native code,
  // one domain over; and `shell: true` is what Node deprecates for argument
  // escaping (DEP0190), printed on every run of three proofs.
  const compiler = join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!existsSync(compiler)) {
    tscOwes = null;
    return tscOwes;
  }
  const run = spawnSync(process.execPath, [compiler, '--build', '--dry'], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 120_000,
  });
  const lines = `${run.stdout ?? ''}`
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const named = lines.map((line) => ({ line, project: /'([^']+)[\\/]tsconfig\.json'/u.exec(line)?.[1] }));
  if (run.status !== 0 || named.length === 0 || named.some(({ project }) => project === undefined)) {
    tscOwes = null;
    return tscOwes;
  }
  tscOwes = named
    .filter(({ line }) => !line.includes('is up to date'))
    .map(({ project }) => relative(repoRoot, project ?? '').split(sep).join('/'));
  return tscOwes;
}

/** @type {readonly string[] | null | undefined} */
let tscOwes;

/**
 * The project a built artefact belongs to: its path up to its `dist` folder, `packages/kernel` for
 * `packages/kernel/dist/index.js` and `''` for a root-level `dist/`. The directory a project's `tsconfig.json` sits in,
 * which is how `tsc --build --dry` names it.
 *
 * @param {string} artefact repo-relative, forward slashes
 */
export function projectOf(artefact) {
  const at = artefact.split('/').indexOf('dist');
  return at <= 0 ? '' : artefact.split('/').slice(0, at).join('/');
}
