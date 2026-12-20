// @ts-check
/**
 * Proof that the IPC contract is exhaustive at compile time (rule B2, C5).
 *
 * C5's central claim is that "an unhandled contract entry is a compile error".
 * That claim is not testable at runtime — by the time a program runs, a missing
 * handler is just a channel that hangs. It has to be proven by compiling code
 * that should not compile and watching the compiler reject it.
 *
 * Every rejection case is paired with a control that must compile. Without the
 * controls, a broken import or a malformed probe tsconfig would fail every case
 * and read as complete success — the failure mode this whole file exists to
 * catch in the contract would then be present in its own proof.
 *
 * Usage: node scripts/proofs/contract.proof.mjs
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { CONTRACT_TYPES, refuseStaleBuild } from '../lib/buildFreshness.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSC_BIN = join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

// EVERY PROBE BELOW IS COMPILED AGAINST THE BUILT DECLARATIONS, because
// `import type … from '@monstera/contract'` resolves to the package's `dist`.
// So a stale build makes this file a confident statement about the contract as
// it was — a compile-fail proof whose expected errors are yesterday's, reported
// as today's. It had no such refusal until 2026-09-09 and no edge in
// `ARTEFACT_EDGES` either, which is why `affectedProofs.mjs` could not name it
// for a contract change: this script imports nothing from the package it tests.
refuseStaleBuild(REPO_ROOT, CONTRACT_TYPES, 2);

// Inside the repository so `@monstera/*` resolves through the workspace links,
// and gitignored so a probe can never be committed.
const PROBE_DIR = join(REPO_ROOT, '.probe');

const PROBE_TSCONFIG = {
  extends: '../tsconfig.base.json',
  compilerOptions: {
    // The base config is composite with declaration output; a type-check-only
    // probe wants neither, and `noEmit` is incompatible with `composite`.
    composite: false,
    declaration: false,
    declarationMap: false,
    noEmit: true,
    types: [],
    lib: ['ES2023'],
  },
};

/**
 * The `setLayerVisibility` spec, complete, as every command-table fixture needs
 * it.
 *
 * Written once and interpolated because the table is EXHAUSTIVE by type: the
 * moment a second command kind existed, every fixture below that omits it
 * failed for that reason rather than for the reason it was written to test —
 * which is how `proof:contract` went red on the commit that added the second
 * kind. Six copies by hand would be six chances to make a fixture's error the
 * wrong one, and the six cases differ from each other only inside
 * `rotatePages`.
 */
const LAYER_SPEC = `  setLayerVisibility: {
    kind: 'setLayerVisibility',
    writer: 'mupdf',
    apply: applySetLayerVisibility,
    capture: captureSetLayerVisibility,
    invert: invertSetLayerVisibility,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The move's entry, for the fixtures that need a table complete except one.
 *
 * Separate from {@link LAYER_SPEC} because the missing-a-kind case omits the
 * NEWEST kind and needs every other one present — so the two cannot be a single
 * blob, and adding a command means adding its constant here.
 */
const MOVE_SPEC = `  movePage: {
    kind: 'movePage',
    writer: 'mupdf',
    apply: applyMovePage,
    capture: captureMovePage,
    invert: invertMovePage,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The first spec declaring `invertible: false`, kept separate for
 * {@link MOVE_SPEC}'s reason — the missing-a-kind case omits the newest kind,
 * which is now this one.
 *
 * It is also the only spec in these fixtures whose `invert` can never be
 * called: `CommandPrior['deletePages']` is `never`.
 */
const DELETE_SPEC = `  deletePages: {
    kind: 'deletePages',
    writer: 'mupdf',
    apply: applyDeletePages,
    capture: captureDeletePages,
    invert: invertDeletePages,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason. A MuPDF writer since ADR-0235; the byte-image fixture is
 * {@link BACKGROUND_SPEC}'s. The watermark's three kinds together, words and the two for a picture (ADR-0300).
 */
const WATERMARK_SPEC = `  watermarkPages: {
    kind: 'watermarkPages',
    writer: 'mupdf',
    apply: applyWatermarkPages,
    capture: captureWatermarkPages,
    invert: invertWatermarkPages,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  watermarkPicture: {
    kind: 'watermarkPicture',
    writer: 'mupdf',
    apply: applyWatermarkPicture,
    capture: captureWatermarkPicture,
    invert: invertWatermarkPicture,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  restyleWatermarkPicture: {
    kind: 'restyleWatermarkPicture',
    writer: 'mupdf',
    apply: applyRestyleWatermarkPicture,
    capture: captureRestyleWatermarkPicture,
    invert: invertRestyleWatermarkPicture,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, kept separate for {@link MOVE_SPEC}'s reason. */
const HEADER_FOOTER_SPEC = `  headerFooterPages: {
    kind: 'headerFooterPages',
    writer: 'mupdf',
    apply: applyHeaderFooterPages,
    capture: captureHeaderFooterPages,
    invert: invertHeaderFooterPages,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, kept separate for {@link MOVE_SPEC}'s reason. */
const BATES_SPEC = `  batesNumberPages: {
    kind: 'batesNumberPages',
    writer: 'mupdf',
    apply: applyBatesNumberPages,
    capture: captureBatesNumberPages,
    invert: invertBatesNumberPages,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason.
 *
 * A pdf-lib spec, and the two below it are MuPDF ones — so this fixture set
 * carries both writer shapes, which is what stops a table that lost the
 * conditional from compiling here.
 */
const BACKGROUND_SPEC = `  setPageBackground: {
    kind: 'setPageBackground',
    writer: 'pdf-lib',
    apply: applySetPageBackground,
    capture: captureSetPageBackground,
    invert: invertSetPageBackground,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

const TRANSITION_SPEC = `  setPageTransition: {
    kind: 'setPageTransition',
    writer: 'mupdf',
    apply: applySetPageTransition,
    capture: captureSetPageTransition,
    invert: invertSetPageTransition,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason.
 *
 * **The one spec here that is invertible AND writes a content stream**, which
 * is the pair every other fixture keeps apart — so a table shape that tied the
 * two together would fail on this member alone.
 */
const RESIZE_SPEC = `  resizePages: {
    kind: 'resizePages',
    writer: 'mupdf',
    apply: applyResizePages,
    capture: captureResizePages,
    invert: invertResizePages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason.
 *
 * The second spec here that is invertible and writes a content stream, and it
 * shares {@link RESIZE_SPEC}'s shape because the two share the wrap.
 */
const DESKEW_SPEC = `  deskewPages: {
    kind: 'deskewPages',
    writer: 'mupdf',
    apply: applyDeskewPages,
    capture: captureDeskewPages,
    invert: invertDeskewPages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason.
 *
 * The spec that rewrites an IMAGE rather than a page attribute or a content
 * stream, and it routes to MuPDF for the reason `deskewPages` does: the engine that
 * can decode the image is the engine about to write it.
 */
const ENHANCE_SPEC = `  enhancePages: {
    kind: 'enhancePages',
    writer: 'mupdf',
    apply: applyEnhancePages,
    capture: captureEnhancePages,
    invert: invertEnhancePages,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason.
 *
 * **The only spec here declaring a pre-read that is not the document's** and the
 * only `stored-effect` one (ADR-0051). It carries no `read`, and that is the
 * probe's subject rather than an omission: the resolver lives on the
 * **declaration**, `CommandSpec` has no such member, and this table is assembled
 * by hand here where the real one spreads `declaredCommands` — so a `read` spelt
 * here is an excess property and says so.
 */
const OCR_SPEC = `  ocrPage: {
    kind: 'ocrPage',
    writer: 'pdf-lib',
    apply: applyOcrPage,
    capture: captureOcrPage,
    invert: invertOcrPage,
    invertible: false,
    undo: 'checkpoint',
    reproducible: false,
    replay: 'stored-effect',
    sources: 'none',
    reads: 'ocr',
  },`;


/**
 * The first spec declaring `reads: 'outline'`, kept separate for
 * {@link MOVE_SPEC}'s reason — the missing-a-kind case omits the newest kind,
 * which is now this one.
 *
 * **Its `apply` takes three parameters**, and that is what makes this filler
 * worth more than bookkeeping: `WriterBinding` resolves the entry's `apply`
 * from the spread declaration's `writer` AND its `reads`, so a table that
 * accepted `applyGenerateToc` beside `reads: 'none'` would mean the axis binds
 * nothing. The reject case below asserts exactly that.
 */
const TOC_SPEC = `  generateToc: {
    kind: 'generateToc',
    writer: 'pdf-lib',
    apply: applyGenerateToc,
    capture: captureGenerateToc,
    invert: invertGenerateToc,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'outline',
  },`;

/**
 * The first spec naming another document, and the one declaring `sources: 'several'`
 * since ADR-0152, kept separate for
 * {@link MOVE_SPEC}'s reason — the missing-a-kind case omits the newest kind,
 * which is now this one.
 *
 * **Its `apply` takes three parameters** and the third is a non-empty list of
 * `MupdfSession`s, the documents merged, which is what makes this filler more than bookkeeping:
 * `WriterBinding` resolves the entry's `apply` from the spread declaration's
 * `writer` AND its `sources`, so a table accepting `applyMergeDocument` beside
 * `sources: 'none'` would mean that axis binds nothing. The reject case below
 * asserts exactly that, and it is the direction the axis DOES hold — the other
 * one is the recorded limit.
 */
const MERGE_SPEC = `  mergeDocument: {
    kind: 'mergeDocument',
    writer: 'mupdf',
    apply: applyMergeDocument,
    capture: captureMergeDocument,
    invert: invertMergeDocument,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'several',
    reads: 'none',
  },`;

/**
 * The first spec declaring `sources: 'one'`, kept separate for
 * {@link MOVE_SPEC}'s reason — the missing-a-kind case omits the newest kind,
 * which is now this one.
 */
const REPLACE_SPEC = `  replacePage: {
    kind: 'replacePage',
    writer: 'mupdf',
    apply: applyReplacePage,
    capture: captureReplacePage,
    invert: invertReplacePage,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'one',
    reads: 'none',
  },`;

/**
 * The newest kind, kept separate for {@link MOVE_SPEC}'s reason — the
 * missing-a-kind case omits it.
 *
 * The first spec whose command is neither a page-tree operation nor a drawing
 * onto the content stream: it writes an object into `/Annots`. Nothing about
 * the table's shape distinguishes those, which is the point — a third kind of
 * effect registers the same way the first two did.
 */
const ANNOTATION_SPEC = `  addAnnotation: {
    kind: 'addAnnotation',
    writer: 'mupdf',
    apply: applyAddAnnotation,
    capture: captureAddAnnotation,
    invert: invertAddAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the first to declare a TARGET — which does not appear
 * here, and that absence is the point rather than an omission.
 *
 * `CommandSpec` is a cross product over `writer`, `sources` and `reads`, because
 * those three decide what an `apply` is handed. ADR-0041's `targets` decides
 * what the BUS does before any apply runs, so it changes no signature and
 * `WriterBinding` does not carry it. Writing it here is a TS2353 excess
 * property — which is how this fixture found out, and the real table gets it
 * only because it spreads the declaration rather than listing fields.
 *
 * So a spec that names existing state and a spec that does not are the same
 * object, and the axis is enforced by cases in `commandBus.test.ts` rather than
 * by a type. Recorded here because a reader comparing this entry with
 * `ANNOTATION_SPEC` would otherwise conclude the axis was forgotten.
 */
const REMOVE_SPEC = `  removeAnnotation: {
    kind: 'removeAnnotation',
    writer: 'mupdf',
    apply: applyRemoveAnnotation,
    capture: captureRemoveAnnotation,
    invert: invertRemoveAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The third annotation entry, and it is the same shape as the second.
 *
 * `targets: 'annotation'` is absent here for `REMOVE_SPEC`'s reason — the axis
 * changes what the BUS decides before any apply runs, so writing it in a spec is
 * a TS2353 excess property. Two kinds now carry it in the declaration table and
 * neither carries it here, which is the axis working rather than a gap.
 */
const PLACE_SPEC = `  placeAnnotation: {
    kind: 'placeAnnotation',
    writer: 'mupdf',
    apply: applyPlaceAnnotation,
    capture: capturePlaceAnnotation,
    invert: invertPlaceAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  reshapeAnnotation: {
    kind: 'reshapeAnnotation',
    writer: 'mupdf',
    apply: applyReshapeAnnotation,
    capture: captureReshapeAnnotation,
    invert: invertReshapeAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * A LINK IS NOT AN ANNOTATION, and this entry is where that shows in the table.
 *
 * Its three functions come from `pageLinks.ts` rather than from the annotation
 * module, because MuPDF's `createLink` and `createAnnotation('Link')` produce
 * different objects — measured 2026-09-06.
 */
const LINK_SPEC = `  addLink: {
    kind: 'addLink',
    writer: 'mupdf',
    apply: applyAddLink,
    capture: captureAddLink,
    invert: invertAddLink,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  setLinkOutline: {
    kind: 'setLinkOutline',
    writer: 'mupdf',
    apply: applySetLinkOutline,
    capture: captureSetLinkOutline,
    invert: invertSetLinkOutline,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  editLink: {
    kind: 'editLink',
    writer: 'mupdf',
    apply: applyEditLink,
    capture: captureEditLink,
    invert: invertEditLink,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The fourth annotation entry, and the fourth `never` prior for a fourth reason.
 *
 * `targets: 'annotation'` is absent here for `REMOVE_SPEC`'s reason: three kinds
 * now carry it in the declaration table and none carries it in a spec, which is
 * the axis working rather than three gaps.
 */
const STYLE_SPEC = `  styleAnnotation: {
    kind: 'styleAnnotation',
    writer: 'mupdf',
    apply: applyStyleAnnotation,
    capture: captureStyleAnnotation,
    invert: invertStyleAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The only command that declares an asset
 * ([ADR-0044](../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)),
 * and **`asset` does not appear here**, which is the axis working rather than a
 * gap.
 *
 * `CommandSpec` is `kind` plus the writer binding plus the two undo axes.
 * `sources` and `reads` are in it because `Apply` is conditional on them;
 * `targets` and `asset` are not, because neither changes any signature — the
 * bus branches on one before it reaches this table and the transport reads the
 * other two modules away. The real table spreads the declaration, which carries
 * both in without an excess-property check; a fixture that spells them out
 * meets one, and the first spelling of this constant did.
 */
const PLACE_IMAGE_SPEC = `  placeImage: {
    kind: 'placeImage',
    writer: 'mupdf',
    apply: applyPlaceImage,
    capture: capturePlaceImage,
    invert: invertPlaceImage,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the one the `missing a command kind` case omits.
 *
 * `invertible: true` with `undo: 'inverse'`, unlike every annotation-adjacent
 * spec beside it: a fill names one widget, so its prior is one value. And like
 * {@link PLACE_IMAGE_SPEC} it spells no `targets`, because `CommandSpec` does
 * not carry that axis — the bus branches on the declaration before this table
 * is reached.
 */
const FILL_SPEC = `  fillFormField: {
    kind: 'fillFormField',
    writer: 'mupdf',
    apply: applyFillFormField,
    capture: captureFillFormField,
    invert: invertFillFormField,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the one the `missing a command kind` case now omits.
 *
 * `invertible: false` with `undo: 'checkpoint'`, unlike {@link FILL_SPEC} beside
 * it: a deleted field's prior state is its widget's whole object graph plus the
 * field dictionary and every ancestor pruned with it.
 */
const DELETE_FIELDS_SPEC = `  deleteFormFields: {
    kind: 'deleteFormFields',
    writer: 'mupdf',
    apply: applyDeleteFormFields,
    capture: captureDeleteFormFields,
    invert: invertDeleteFormFields,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the one the `missing a command kind` case now omits.
 *
 * **The first form command routed to `pdf-lib`**, which is why its three
 * functions arrive on the second import line rather than the first: §3's matrix
 * puts *Form fields: create* on `@cantoo/pdf-lib`, so they are on the barrel and
 * not behind the `/engine` subpath that binds the native library. That is the
 * property the second import block exists to hold, and this entry is the first
 * one where a reader might expect otherwise — its three siblings on the form
 * rows are all MuPDF's.
 */
const CREATE_FIELD_SPEC = `  createFormField: {
    kind: 'createFormField',
    writer: 'pdf-lib',
    apply: applyCreateFormField,
    capture: captureCreateFormField,
    invert: invertCreateFormField,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The three that change a field that exists (ADR-0193): pdf-lib's, `createFormField`'s entry over again, and on the barrel
 * for the same reason. One capture and one invert serve all three because each records no prior state.
 */
const EDIT_FIELD_SPECS = ['editFormFields', 'duplicateFormField', 'setTabOrder']
  .map(
    (kind) => `  ${kind}: {
    kind: '${kind}',
    writer: 'pdf-lib',
    apply: ${{ editFormFields: 'applyEditFormFields', duplicateFormField: 'applyDuplicateFormField', setTabOrder: 'applySetTabOrder' }[kind]},
    capture: captureFieldEdit,
    invert: invertFieldEdit,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`,
  )
  .join('\n');

/**
 * The newest kind, and the one the `missing a command kind` case now omits.
 *
 * **The second command to declare an asset**, which is invisible here for the
 * same reason `purpose` is: these fixtures exercise `CommandSpecs`' shape, and
 * spelling every declared axis would make each of twenty-nine of them a copy of
 * the declaration table. What it does hold is the routing — MuPDF, on the
 * `/engine` subpath, because reading an FDF is reading PDF syntax.
 */
const IMPORT_DATA_SPEC = `  importFormData: {
    kind: 'importFormData',
    writer: 'mupdf',
    apply: applyImportFormData,
    capture: captureImportFormData,
    invert: invertImportFormData,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the FIRST routed to a third writer of record.
 *
 * Its import line is the interesting part rather than its body: PDFium is
 * behind `@monstera/kernel/pdfium`, a third entry point, because
 * `@monstera/kernel/engine` means *binds a native library* and there are now
 * two of those — a single subpath would make importing either engine load both
 * ([ADR-0048](../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md)'s
 * correction, one layer down from the AppContainer). So this fixture failing to
 * resolve would mean somebody had folded the two engines into one specifier.
 *
 * **The first `invertible: true` in these fixtures that routes to a byte-image
 * writer**, which ADR-0039's addition of 2026-09-09 priced: the choice is about
 * retention, not about a serialise both declarations pay.
 */
const REPLACE_TEXT_SPEC = `  replaceTextObject: {
    kind: 'replaceTextObject',
    writer: 'pdfium',
    apply: applyReplaceTextObject,
    capture: captureReplaceTextObject,
    invert: invertReplaceTextObject,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Terminal for its own reason, which is the axis rather than the word.
 *
 * `flattenFormFields`' prior is unserialisable. This one's prior exists, serialises cleanly and is
 * **document-scaled** — every object the replacement changed — and
 * `CommandLog.trimTo`'s rule is that an invertible entry retains nothing
 * document-scaled.
 */
const REPLACE_ALL_SPEC = `  replaceAllText: {
    kind: 'replaceAllText',
    writer: 'pdfium',
    apply: applyReplaceAllText,
    capture: captureReplaceAllText,
    invert: invertReplaceAllText,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * One occurrence replaced by its point (ADR-0156): invertible through the text-object inverse, its prior being one
 * object's string.
 */
const REPLACE_AT_SPEC = `  replaceTextAt: {
    kind: 'replaceTextAt',
    writer: 'pdfium',
    apply: applyReplaceTextAt,
    capture: captureReplaceTextAt,
    invert: invertReplaceTextObject,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Terminal for a FOURTH reason, and it is the first one reached from the far
 * end: PDFium can take a Form XObject apart and offers nothing that builds one,
 * so every piece survives on the page and the container is what has no inverse.
 */
const PROMOTE_SPEC = `  promoteFormObjects: {
    kind: 'promoteFormObjects',
    writer: 'pdfium',
    apply: applyPromoteFormObjects,
    capture: capturePromoteFormObjects,
    invert: invertPromoteFormObjects,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind (ADR-0096), kept separate for {@link MOVE_SPEC}'s reason. Terminal because a block edit makes and
 * removes objects, and PDFium can describe an object and cannot rebuild one.
 */
const EDIT_BLOCK_SPEC = `  editTextBlock: {
    kind: 'editTextBlock',
    writer: 'pdfium',
    apply: applyEditTextBlock,
    capture: captureEditTextBlock,
    invert: invertEditTextBlock,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind (ADR-0176), kept separate for {@link MOVE_SPEC}'s reason: `editTextBlock`'s intent written by MuPDF,
 * terminal until its prior lands, and the one MuPDF spec declaring a pre-read, so its `apply` takes the read third.
 */
const EDIT_OPERATORS_SPEC = `  editTextOperators: {
    kind: 'editTextOperators',
    writer: 'mupdf',
    apply: applyEditTextOperators,
    capture: captureEditTextOperators,
    invert: invertEditTextOperators,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'pageRuns',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason; it was the newest kind until
 * `importPageAsLayer`.
 *
 * `enhancePages`' shape exactly — MuPDF, terminal, reapply-intent — because it rewrites a
 * page's image through the same write, and then the page's boxes and content besides.
 */
const SCAN_SPEC = `  straightenScans: {
    kind: 'straightenScans',
    writer: 'mupdf',
    apply: applyStraightenScans,
    capture: captureStraightenScans,
    invert: invertStraightenScans,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason; it was the newest kind until
 * `importAnnotations`.
 *
 * The second spec declaring `sources: 'one'` (merge declares `'several'` since ADR-0152), and `replacePage`'s shape exactly — MuPDF,
 * checkpoint, reapply-intent — because it reads another open document's page into this one.
 * Its three functions are `layers.ts`', not `pageMerge.ts`', because the command writes
 * `/OCProperties` and that module is its one writer (ADR-0064).
 */
const IMPORT_LAYER_SPEC = `  importPageAsLayer: {
    kind: 'importPageAsLayer',
    writer: 'mupdf',
    apply: applyImportPageAsLayer,
    capture: captureImportPageAsLayer,
    invert: invertImportPageAsLayer,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'one',
    reads: 'none',
  },`;

/**
 * THE NEWEST KIND, and the one the `missing a command kind` case now omits.
 *
 * **The first fixture here that is invertible with `undo: 'inverse'`**, which is why it is worth
 * a sentence rather than being filler like its neighbours: every other spec in this file declares
 * `invertible: false`, so the complete-table case was compiling a table in which the two axes'
 * *true* combination appeared nowhere. It is the annotation walk's first — one index and one
 * string, where its three neighbours each name a list.
 */
const EDIT_ANNOTATION_TEXT_SPEC = `  editAnnotationText: {
    kind: 'editAnnotationText',
    writer: 'mupdf',
    apply: applyEditAnnotationText,
    capture: captureEditAnnotationText,
    invert: invertEditAnnotationText,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The newest kind, and the one the missing-kind case below now omits.
 *
 * `addAnnotation`'s axes rather than `editAnnotationText`'s, which is what makes it
 * worth its own constant: it mints an annotation whose walk index is not in its
 * payload, so it is `invertible: false` with a checkpoint undo — the neighbour above
 * is the walk's one invertible command, and a copy of it here would have compiled a
 * table in which the *true* combination appeared twice and this shape not at all.
 */
/**
 * THE NEWEST KIND (2026-09-24, ADR-0103), and the one the missing-kind case now omits.
 * `editAnnotationText`'s axes exactly — one index and one string, so invertible with an inverse
 * undo — because it rewrites `/T` where that command rewrites `/Contents`.
 */
/** A placed signature, typed or drawn (ADR-0133): {@link PLACE_IMAGE_SPEC}'s axes, for its reasons. */
const PLACE_SIGNATURE_MARK_SPEC = `  placeSignatureMark: {
    kind: 'placeSignatureMark',
    writer: 'mupdf',
    apply: applyPlaceSignatureMark,
    capture: capturePlaceSignature,
    invert: invertPlaceSignature,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * A placed signature that is a picture — the NEWEST kind since 2026-10-02, and the one the `missing a command kind`
 * case omits. Its asset is not spelt here, for {@link PLACE_IMAGE_SPEC}'s reason.
 */
const PLACE_SIGNATURE_PICTURE_SPEC = `  placeSignaturePicture: {
    kind: 'placeSignaturePicture',
    writer: 'mupdf',
    apply: applyPlaceSignaturePicture,
    capture: capturePlaceSignature,
    invert: invertPlaceSignature,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * A Reset form button carried out (the owner's F7) — the NEWEST kind since 2026-10-14, and the one the `missing a
 * command kind` case omits. `importFormData`'s axes: the prior is every value the action names, so a checkpoint.
 */
const RESET_FORM_SPEC = `  resetForm: {
    kind: 'resetForm',
    writer: 'mupdf',
    apply: applyResetForm,
    capture: captureResetForm,
    invert: invertResetForm,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Every stamp of one kind taken off every page (ADR-0246); it was the newest kind until `resetWholeForm`. A checkpoint,
 * as the stamps it removes are.
 */
const REMOVE_MARKS_SPEC = `  removePageMarks: {
    kind: 'removePageMarks',
    writer: 'mupdf',
    apply: applyRemovePageMarks,
    capture: captureRemovePageMarks,
    invert: invertRemovePageMarks,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Reset form on the ribbon (the owner's R23); it was the newest kind until `showHideFields`. {@link RESET_FORM_SPEC}'s
 * axes, for its reason.
 */
const RESET_WHOLE_FORM_SPEC = `  resetWholeForm: {
    kind: 'resetWholeForm',
    writer: 'mupdf',
    apply: applyResetWholeForm,
    capture: captureResetWholeForm,
    invert: invertResetWholeForm,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * A push button's Show or hide fields step (ADR-0259) — the newest kind from 2026-10-22 until `editDrawnObject`.
 * {@link RESET_FORM_SPEC}'s axes, for its reason.
 */
const SHOW_HIDE_FIELDS_SPEC = `  showHideFields: {
    kind: 'showHideFields',
    writer: 'mupdf',
    apply: applyShowHideFields,
    capture: captureShowHideFields,
    invert: invertShowHideFields,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Edit object's drawn-object edit (ADR-0264) — the NEWEST kind since 2026-10-23, and the one the `missing a command
 * kind` case omits. MuPDF, terminal by decision, its undo the checkpoint, like `editTextOperators` without a pre-read.
 */
const EDIT_DRAWN_SPEC = `  editDrawnObject: {
    kind: 'editDrawnObject',
    writer: 'mupdf',
    apply: applyEditDrawnObject,
    capture: captureEditDrawnObject,
    invert: invertEditDrawnObject,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

const SET_ANNOTATION_AUTHOR_SPEC = `  setAnnotationAuthor: {
    kind: 'setAnnotationAuthor',
    writer: 'mupdf',
    apply: applySetAnnotationAuthor,
    capture: captureSetAnnotationAuthor,
    invert: invertSetAnnotationAuthor,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

const REPLY_TO_ANNOTATION_SPEC = `  replyToAnnotation: {
    kind: 'replyToAnnotation',
    writer: 'mupdf',
    apply: applyReplyToAnnotation,
    capture: captureReplyToAnnotation,
    invert: invertReplyToAnnotation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, kept separate for {@link MOVE_SPEC}'s reason; it was the newest kind until
 * `editAnnotationText`.
 *
 * `importFormData`'s shape exactly — MuPDF, checkpoint, reapply-intent, a picked file's bytes —
 * because it reads a file into annotations the way that command reads one into fields (ADR-0077).
 */
const IMPORT_ANNOTATIONS_SPEC = `  importAnnotations: {
    kind: 'importAnnotations',
    writer: 'mupdf',
    apply: applyImportAnnotations,
    capture: captureImportAnnotations,
    invert: invertImportAnnotations,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * The first spec whose command declares `purpose: 'removal'`.
 *
 * That axis is not spelt in these fixtures for the reason none of the others is
 * either: they exercise `CommandSpecs`' shape, and every axis a declaration
 * carries would make each of twenty-eight fixtures a copy of the declaration
 * table.
 */
const FLATTEN_SPEC = `  flattenFormFields: {
    kind: 'flattenFormFields',
    writer: 'mupdf',
    apply: applyFlattenFormFields,
    capture: captureFlattenFormFields,
    invert: invertFlattenFormFields,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler. A protection change is invertible since ADR-0171 Decision 8, its prior held beside the log entry rather
 * than in it; the fixture spells it like every other, because what these exercise is `CommandSpecs`' shape.
 */
const PROTECT_SPEC = `  setDocumentProtection: {
    kind: 'setDocumentProtection',
    writer: 'mupdf',
    apply: applySetDocumentProtection,
    capture: captureSetDocumentProtection,
    invert: invertSetDocumentProtection,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-held-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, on §4's removal row like `FLATTEN_SPEC` and for the same reason. */
const REDACT_SPEC = `  applyRedactions: {
    kind: 'applyRedactions',
    writer: 'mupdf',
    apply: applyApplyRedactions,
    capture: captureApplyRedactions,
    invert: invertApplyRedactions,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
  applyRedactionMark: {
    kind: 'applyRedactionMark',
    writer: 'mupdf',
    apply: applyApplyRedactionMark,
    capture: captureApplyRedactions,
    invert: invertApplyRedactions,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler. Marks by search; the burn-in above is what removes anything. */
const MARK_MATCHES_SPEC = `  markMatchesForRedaction: {
    kind: 'markMatchesForRedaction',
    writer: 'mupdf',
    apply: applyMarkMatchesForRedaction,
    capture: captureMarkMatchesForRedaction,
    invert: invertMarkMatchesForRedaction,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, the document's own information (ADR-0283): a checkpoint, as Sanitize's. */
const DOCUMENT_INFORMATION_SPEC = `  setDocumentInformation: {
    kind: 'setDocumentInformation',
    writer: 'mupdf',
    apply: applySetDocumentInformation,
    capture: captureSetDocumentInformation,
    invert: invertSetDocumentInformation,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, the third on §4's removal row. */
const SANITIZE_SPEC = `  sanitizeDocument: {
    kind: 'sanitizeDocument',
    writer: 'mupdf',
    apply: applySanitizeDocument,
    capture: captureSanitizeDocument,
    invert: invertSanitizeDocument,
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/**
 * Filler, and the only spec here routed to a THIRD writer.
 *
 * `signpdf` is hosted like `pdf-lib`, so its spec has the same image-in, image-out
 * shape; what makes it worth a fixture of its own is that `commandSpecs.ts`
 * spreads three writers' tables now, and a table missing one is the failure this
 * file exists for.
 */
const SIGN_SPEC = `  signDocument: {
    kind: 'signDocument',
    writer: 'signpdf',
    apply: applySignDocument,
    capture: captureSignDocument,
    invert: invertSignDocument,
    invertible: false,
    undo: 'checkpoint',
    reproducible: false,
    replay: 'stored-effect',
    sources: 'none',
    reads: 'none',
  },`;

const CROP_SPEC = `  cropPages: {
    kind: 'cropPages',
    writer: 'mupdf',
    apply: applyCropPages,
    capture: captureCropPages,
    invert: invertCropPages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, kept separate for {@link MOVE_SPEC}'s reason. */
const INSERT_SPEC = `  insertBlankPage: {
    kind: 'insertBlankPage',
    writer: 'mupdf',
    apply: applyInsertBlankPage,
    capture: captureInsertBlankPage,
    invert: invertInsertBlankPage,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler, kept separate for {@link MOVE_SPEC}'s reason. */
const SWAP_SPEC = `  swapPages: {
    kind: 'swapPages',
    writer: 'mupdf',
    apply: applySwapPages,
    capture: captureSwapPages,
    invert: invertSwapPages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** Filler for the newest kind, kept separate for {@link MOVE_SPEC}'s reason. */
const DUPLICATE_SPEC = `  duplicatePage: {
    kind: 'duplicatePage',
    writer: 'mupdf',
    apply: applyDuplicatePage,
    capture: captureDuplicatePage,
    invert: invertDuplicatePage,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },`;

/** What a command-table fixture imports: three per command kind. */
const SPEC_IMPORTS = `import {
  applyRotatePages,
  captureRotatePages,
  invertRotatePages,
  applySetLayerVisibility,
  captureSetLayerVisibility,
  invertSetLayerVisibility,
  applyMovePage,
  captureMovePage,
  invertMovePage,
  applyDeletePages,
  captureDeletePages,
  invertDeletePages,
  applyDuplicatePage,
  captureDuplicatePage,
  invertDuplicatePage,
  applySwapPages,
  captureSwapPages,
  invertSwapPages,
  applyInsertBlankPage,
  captureInsertBlankPage,
  invertInsertBlankPage,
  applyCropPages,
  captureCropPages,
  invertCropPages,
  applySetPageTransition,
  captureSetPageTransition,
  invertSetPageTransition,
  applyResizePages,
  captureResizePages,
  invertResizePages,
  applyDeskewPages,
  captureDeskewPages,
  invertDeskewPages,
  applyEnhancePages,
  captureEnhancePages,
  invertEnhancePages,
  applyStraightenScans,
  captureStraightenScans,
  invertStraightenScans,
  applyOcrPage,
  captureOcrPage,
  invertOcrPage,
  applyMergeDocument,
  captureMergeDocument,
  invertMergeDocument,
  applyReplacePage,
  captureReplacePage,
  invertReplacePage,
  applyImportPageAsLayer,
  captureImportPageAsLayer,
  invertImportPageAsLayer,
  applyImportAnnotations,
  captureImportAnnotations,
  invertImportAnnotations,
  applyEditAnnotationText,
  captureEditAnnotationText,
  invertEditAnnotationText,
  applySetAnnotationAuthor,
  captureSetAnnotationAuthor,
  invertSetAnnotationAuthor,
  applyReplyToAnnotation,
  captureReplyToAnnotation,
  invertReplyToAnnotation,
  applyAddAnnotation,
  captureAddAnnotation,
  invertAddAnnotation,
  applyRemoveAnnotation,
  captureRemoveAnnotation,
  invertRemoveAnnotation,
  applyPlaceAnnotation,
  capturePlaceAnnotation,
  invertPlaceAnnotation,
  applyReshapeAnnotation,
  captureReshapeAnnotation,
  invertReshapeAnnotation,
  applyAddLink,
  captureAddLink,
  invertAddLink,
  applySetLinkOutline,
  captureSetLinkOutline,
  invertSetLinkOutline,
  applyEditLink,
  captureEditLink,
  invertEditLink,
  applyStyleAnnotation,
  captureStyleAnnotation,
  invertStyleAnnotation,
  applyPlaceImage,
  capturePlaceImage,
  invertPlaceImage,
  applyPlaceSignatureMark,
  applyPlaceSignaturePicture,
  capturePlaceSignature,
  invertPlaceSignature,
  applyResetForm,
  captureResetForm,
  invertResetForm,
  applyFillFormField,
  captureFillFormField,
  invertFillFormField,
  applyDeleteFormFields,
  captureDeleteFormFields,
  invertDeleteFormFields,
  applyFlattenFormFields,
  captureFlattenFormFields,
  invertFlattenFormFields,
  applySetDocumentProtection,
  captureSetDocumentProtection,
  invertSetDocumentProtection,
  applyApplyRedactionMark,
  applyApplyRedactions,
  captureApplyRedactions,
  invertApplyRedactions,
  applyMarkMatchesForRedaction,
  captureMarkMatchesForRedaction,
  invertMarkMatchesForRedaction,
  applySanitizeDocument,
  captureSanitizeDocument,
  invertSanitizeDocument,
  applySetDocumentInformation,
  captureSetDocumentInformation,
  invertSetDocumentInformation,
  applySignDocument,
  captureSignDocument,
  invertSignDocument,
  applyImportFormData,
  captureImportFormData,
  invertImportFormData,
  applyEditTextOperators,
  captureEditTextOperators,
  invertEditTextOperators,
  applyEditDrawnObject,
  captureEditDrawnObject,
  invertEditDrawnObject,
  applyWatermarkPages,
  captureWatermarkPages,
  invertWatermarkPages,
  applyWatermarkPicture,
  captureWatermarkPicture,
  invertWatermarkPicture,
  applyRestyleWatermarkPicture,
  captureRestyleWatermarkPicture,
  invertRestyleWatermarkPicture,
  applyHeaderFooterPages,
  captureHeaderFooterPages,
  invertHeaderFooterPages,
  applyBatesNumberPages,
  captureBatesNumberPages,
  invertBatesNumberPages,
  applyRemovePageMarks,
  captureRemovePageMarks,
  invertRemovePageMarks,
  applyResetWholeForm,
  captureResetWholeForm,
  invertResetWholeForm,
  applyShowHideFields,
  captureShowHideFields,
  invertShowHideFields,
} from '@monstera/kernel/engine';
// A SECOND IMPORT LINE, and the module it names is the finding rather than an
// inconvenience: setPageBackground routes to a byte-image writer that runs in
// main, so its three functions are on the BARREL and not behind the /engine
// subpath (ADR-0039). That subpath holds what binds a native library, and
// nothing routed to pdf-lib may be there -- so this line failing to resolve
// would mean somebody had moved them into it.
import {
  applySetPageBackground,
  captureSetPageBackground,
  invertSetPageBackground,
  applyGenerateToc,
  captureGenerateToc,
  invertGenerateToc,
  applyCreateFormField,
  captureCreateFormField,
  invertCreateFormField,
  applyEditFormFields,
  applyDuplicateFormField,
  applySetTabOrder,
  captureFieldEdit,
  invertFieldEdit,
} from '@monstera/kernel';
// A THIRD IMPORT LINE, and it is a claim about the module graph rather than a
// convenience. \`@monstera/kernel/engine\` means "binds a native library", and
// from 2026-09-09 there are two of those -- so PDFium has its own entry point
// and importing either engine does not load the other. This line failing to
// resolve would mean the two had been folded into one specifier.
import {
  applyReplaceTextObject,
  captureReplaceTextObject,
  invertReplaceTextObject,
  applyReplaceAllText,
  captureReplaceAllText,
  invertReplaceAllText,
  applyReplaceTextAt,
  captureReplaceTextAt,
  applyPromoteFormObjects,
  capturePromoteFormObjects,
  invertPromoteFormObjects,
  applyEditTextBlock,
  captureEditTextBlock,
  invertEditTextBlock,
} from '@monstera/kernel/pdfium';`;

/**
 * One probe.
 *
 * A `reject` case declares **why** it expects to be rejected, not merely that
 * it is. Without that, a case passes on any compiler error at all — a typo in
 * the probe, a renamed export, an unrelated second error — and six of the
 * command cases below differ from each other only in which property is wrong.
 * `code` anchors the diagnostic; `because` is matched against its reason line,
 * never its summary. See {@link diagnose}.
 *
 * `notBecause` is **required on every reject case**, and `null` is a decision
 * rather than an omission: it says *this diagnostic quotes no other property
 * name that could match spuriously*. Left optional, a case with nothing
 * excludable and a case whose author did not think about it look identical, and
 * only one of those is fine. The runtime check below refuses an undeclared one.
 *
 * @typedef {{
 *   name: string,
 *   expect: 'reject' | 'allow',
 *   source: string,
 *   code?: string,
 *   because?: RegExp,
 *   notBecause?: RegExp | null,
 * }} Case
 * @type {readonly Case[]}
 */
const CASES = [
  {
    name: 'a complete handler map compiles',
    expect: 'allow',
    // The control. Every rejection below is only meaningful because this passes.
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { ok, asDocVersion } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: '1.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
  'app.ocrLanguages': () => Promise.resolve(ok({ languages: [] })),
  'app.fontFamilies': () => Promise.resolve(ok({ listed: false, families: [], more: 0 })),
  'app.bundledFace': () => Promise.resolve(ok({ bytes: new Uint8Array([0, 1, 0]) })),
  'app.components': () => Promise.resolve(ok({ components: [] })),
  'app.prepareEditing': () => Promise.resolve(ok({ started: false })),
  'app.releaseMemory': () => Promise.resolve(ok({ kind: 'nothing-to-release' })),
  'app.rendererEnded': () => Promise.resolve(ok({ kind: 'none' })),
  'document.held': () => Promise.resolve(ok({ documents: [] })),
  'app.reviewPrompt': () => Promise.resolve(ok({ asks: 'nothing' })),
  'app.review': () => Promise.resolve(ok({ opened: false })),
  'document.open': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.recent': () =>
    Promise.resolve(ok({ entries: [], lastExitClean: true, lastSession: [] })),
  'document.recentPreview': () => Promise.resolve(ok({ kind: 'none' as const })),
  'document.clearRecent': () => Promise.resolve(ok({ cleared: 0 })),
  'document.openRecent': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'document.close': () => Promise.resolve(ok({ closed: true })),
  'document.unsaved': () => Promise.resolve(ok({ unsaved: true })),
  'document.unlock': () => Promise.resolve(ok({ kind: 'not-locked' as const })),
  'document.sign': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signatures': () => Promise.resolve(ok({ signatures: [], unreadable: false, fileChanged: false })),
  'document.saveSignedVersion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signedVersionVerifies': () => Promise.resolve(ok({ verifies: false })),
  'document.certification': () => Promise.resolve(ok({ certification: null, signed: false })),
  'document.execute': () =>
    Promise.resolve(ok({ version: asDocVersion(1), byteLength: 4096, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [], changedPages: 'all' as const })),
  'document.undo': () => Promise.resolve(ok({ kind: 'nothing-to-undo' as const })),
  'document.redo': () => Promise.resolve(ok({ kind: 'nothing-to-redo' as const })),
  'document.save': () => Promise.resolve(ok({ kind: 'saved' as const, version: asDocVersion(1), cleared: null, held: [] })),
  'document.deleteHeldCopies': () => Promise.resolve(ok({ held: [] })),
  'document.extract': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'docusign.send': () => Promise.resolve(ok({ kind: 'no-integration-key' as const })),
  'docusign.retrieve': () => Promise.resolve(ok({ kind: 'nothing-sent' as const })),
  'document.snapshotRegion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.importFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.flatFieldCandidates': () =>
    Promise.resolve(ok({ version: asDocVersion(1), candidates: [], truncated: false, alreadyFields: 0 })),
  'document.formFieldProperties': () => Promise.resolve(ok({ version: asDocVersion(1), fields: [] })),
  'document.buttonActions': () => Promise.resolve(ok({ version: asDocVersion(1), steps: null })),
  'document.openButtonLink': () => Promise.resolve(ok({ kind: 'opened' })),
  'document.submitButtonForm': () => Promise.resolve(ok({ kind: 'sent' })),
  'document.openButtonFile': () => Promise.resolve(ok({ kind: 'absent' })),
  'document.textBlocks': () =>
    Promise.resolve(ok({ version: asDocVersion(1), blocks: [], next: null, truncated: false, formsLeft: { deeper: false, more: false, unnamed: false }, unaddressable: 0, rewrite: 'objects' as const })),
  'document.blockFaces': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], runs: [] })),
  'document.pageObjects': () =>
    Promise.resolve(ok({ version: asDocVersion(1), objects: [], next: null, truncated: false })),
  'document.renderPage': ({ width, height }) =>
    Promise.resolve(
      ok({ version: asDocVersion(1), width, height, png: new Uint8Array([0x89, 0x50]) }),
    ),
  'document.split': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPageImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportText': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportWord': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPowerPoint': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportExcel': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.print': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.email': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.exportPdfa': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.curvesNotice': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.convertTextToCurves': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.optimizeMeasure': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.optimize': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.saveCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.workOnCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.fileAccess': () => Promise.resolve(ok({ access: 'writable' as const })),
  'document.newerOf': () => Promise.resolve(ok({ newer: 'neither' as const })),
  'document.insertImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCsv': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'work.progress': () => Promise.resolve(ok({ kind: 'idle' as const })),
  'work.cancel': () => Promise.resolve(ok({ cancelled: false })),
  'document.newFromOffice': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCapture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.openFromUrl': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.appendMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editPageExternally': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.awaitExternalEdit': () => Promise.resolve(ok({ kind: 'ended' as const })),
  'document.reimportExternalEdit': () => Promise.resolve(ok({ kind: 'no-edit' as const })),
  'document.placeImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.placeSignature': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.list': () => Promise.resolve(ok({ entries: [] })),
  'library.picture': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'library.addPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.keepSignature': () => Promise.resolve(ok({ kind: 'full' as const, limit: 16 })),
  'signature.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'watermark.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.pageWordBoxes': () => Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false })),
  'library.remove': () => Promise.resolve(ok({ removed: false })),
  'document.placeBarcode': () => Promise.resolve(ok({ kind: 'refused' as const })),
  'document.exportAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.accessibilityCheck': () =>
    Promise.resolve(ok({ version: asDocVersion(1), rules: [], humanChecks: [] })),
  'document.importAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.copyAnnotations': () => Promise.resolve(ok({ kind: 'nothing-copyable' as const })),
  'document.annotationWords': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.openLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.pasteAnnotations': () => Promise.resolve(ok({ kind: 'empty' as const })),
  'document.pageBarcodes': () =>
    Promise.resolve(ok({ version: asDocVersion(1), barcodes: [], truncated: false })),
  'document.readRange': ({ begin, end }) =>
    Promise.resolve(ok({ kind: 'bytes' as const, bytes: new Uint8Array(end - begin) })),
  'document.viewModel': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, rotations: [0], direction: 'L2R' as const })),
  'document.searchPage': () =>
    Promise.resolve(ok({ version: asDocVersion(1), matches: [], truncated: false })),
  'document.pageTextLayer': () =>
    Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false, kind: 'empty', ownLayer: 'none' })),
  'document.pageWordCount': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), words: 0, characters: 0, charactersNoSpaces: 0, lines: 0, cjkCharacters: 0 }),
    ),
  'document.pageStructure': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), nodes: [], truncated: false, untaggedLines: 0, images: 0 }),
    ),
  'document.pageTables': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, tables: [], truncated: false })),
  'document.pageAdjustment': () => Promise.resolve(ok({ version: asDocVersion(1), outcome: 'changes' })),
  'document.pageLinks': () => Promise.resolve(ok({ version: asDocVersion(1), links: [], next: null, truncated: false })),
  'document.destinations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), destinations: [], next: null, truncated: false })),
  'document.layers': () => Promise.resolve(ok({ version: asDocVersion(1), layers: [], next: null, truncated: false })),
  'document.fonts': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], truncated: false })),
  'document.information': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        information: {
          fields: { title: '', author: '', subject: '', keywords: '', created: null, modified: null },
          has: { info: false, xmp: false },
          creator: null,
          producer: null,
          format: 'PDF-1.7',
          encryption: 'None',
          permissions: { print: true, copy: true, edit: true, annotate: true },
          pageCount: 1,
          firstPage: { width: 612, height: 792 },
          permanentId: null,
        },
      }),
    ),
  'document.pageMarks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        marks: {
          watermark: { pages: null, settings: null, others: 0, inline: 0 },
          headerFooter: { pages: null, settings: null, others: 0, inline: 0 },
          bates: { pages: null, settings: null, others: 0, inline: 0 },
          older: 0,
        },
      }),
    ),
  'document.annotations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), annotations: [], next: null, truncated: false })),
  'document.formFields': () =>
    Promise.resolve(ok({ version: asDocVersion(1), fields: [], next: null, truncated: false })),
  'document.duplicatePages': () =>
    Promise.resolve(ok({ version: asDocVersion(1), groups: [], truncated: false })),
  'settings.load': () => Promise.resolve(ok({ stored: {} })),
  'settings.save': () => Promise.resolve(ok({ stored: true as const })),
  'ai.models': () => Promise.resolve(ok({ source: 'fallback', models: [] })),
  'ai.models.held': () => {
    const none = { source: 'fallback' as const, models: [] };
    return Promise.resolve(ok({ anthropic: none, openai: none, gemini: none, mistral: none, xai: none, 'azure-openai': none, openrouter: none, groq: none, perplexity: none, deepseek: none }));
  },
  'ai.checkKey': () => Promise.resolve(ok({ accepted: false, problem: 'unauthorised' })),
  'ai.history.save': () => Promise.resolve(ok({ saved: false, conversation: null })),
  'ai.history.clear': () => Promise.resolve(ok({ cleared: 0 })),
  'ai.history.note': () => Promise.resolve(ok({ show: false })),
  'ai.history.clearFile': () => Promise.resolve(ok({})),
  'ai.history.list': () => Promise.resolve(ok({ conversations: [], next: null })),
  'ai.history.read': () => Promise.resolve(ok({ conversation: null })),
  'ai.history.remove': () => Promise.resolve(ok({ removed: false })),
  'window.copyText': () => Promise.resolve(ok({ copied: false })),
  'app.openWebPage': () => Promise.resolve(ok({ opened: false })),
  'app.openStore': () => Promise.resolve(ok({ opened: false })),
  'app.updateStatus': () => Promise.resolve(ok({ status: { kind: 'dormant' } })),
  'document.openWaiting': () => Promise.resolve(ok({ opened: [] })),
  'document.openSeveral': () => Promise.resolve(ok({ opened: [] })),
  'app.acknowledgeSecurityUpdate': () => Promise.resolve(ok({ acknowledged: false })),
  'settings.export': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'settings.import': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'ai.ask': () => Promise.resolve(ok({ started: false, sent: null })),
  'ai.attach': () => Promise.resolve(ok({ files: [], dropped: 0 })),
  'ai.stop': () => Promise.resolve(ok({ stopped: false })),
  'ai.openSource': () => Promise.resolve(ok({ opened: false })),
  'ai.translatePage': () => Promise.resolve(ok({ kind: 'nothing-to-translate' as const })),
  'ai.translateText': () => Promise.resolve(ok({ kind: 'translated' as const, text: '' })),
  'document.openBarcodeLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.saveBarcodeContact': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.listBackups': () => Promise.resolve(ok({ kind: 'listed' as const, versions: [] })),
  'document.restoreBackup': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.adoptOldBackups': () => Promise.resolve(ok({ kind: 'adopted' as const, moved: 0 })),
  'app.clearBackups': () => Promise.resolve(ok({ kind: 'cleared' as const, removed: 0 })),
  'cloud.status': () => Promise.resolve(ok({ providers: [] })),
  'cloud.signIn': () => Promise.resolve(ok({ kind: 'done' })),
  'cloud.signOut': () => Promise.resolve(ok({ state: 'signed-out' })),
  'cloud.list': () => Promise.resolve(ok({ kind: 'listed', files: [] })),
  'cloud.open': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.pick': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.saveBack': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.access': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.uploadCopy': () => Promise.resolve(ok({ kind: 'done' })),
  'settings.loadSecrets': () => Promise.resolve(ok({ stored: [], available: false })),
  'settings.saveSecret': () => Promise.resolve(ok({ stored: true as const })),
  'log.reveal': () => Promise.resolve(ok({ revealed: true })),
  'file.reveal': () => Promise.resolve(ok({ revealed: true })),
  'crashReport.pending': () => Promise.resolve(ok({ report: null })),
  'crashReport.share': () => Promise.resolve(ok({ outcome: 'unavailable' as const })),
  'crashReport.dismiss': () => Promise.resolve(ok({ dismissed: true })),
  'window.titleBarOverlay': () => Promise.resolve(ok({ applied: true })),
  'window.close': () => Promise.resolve(ok({ closing: true })),
  'window.edit': () => Promise.resolve(ok({ done: true })),
  'window.closeListening': () => Promise.resolve(ok({ acknowledged: true })),
  'spelling.dictionary': () =>
    Promise.resolve(
      ok({
        kind: 'dictionary' as const,
        language: 'en' as const,
        affix: new Uint8Array(),
        words: new Uint8Array(),
      }),
    ),
};
`,
  },
  {
    name: 'a handler map missing a channel does not compile',
    expect: 'reject',
    code: 'TS2741',
    // Anchored on the type it is missing FROM. Without that tail this pattern
    // also matched the client-stub case's diagnostic, which begins with exactly
    // the same words before continuing `…but required in type 'ClientApi…`. The
    // cross-product check found it; the two were never a hand-written pair.
    because:
      /Property ''document\.execute'' is missing in type '\{…\}' but required in type 'Handlers</u,
    notBecause: null,
    // Exactly ONE channel omitted, deliberately. An empty map is missing every
    // channel, and TypeScript then reports TS2739 with a LIST — a diagnostic
    // that names no particular channel and whose code changes the day a second
    // one is declared. Omitting one keeps the failure singular, so the matcher
    // can anchor on the name of the thing that is missing.
    //
    // THAT DAY ARRIVED: `document.open` landed 2026-08-28 and this fixture went
    // from missing one to missing two, turning TS2741 into TS2739 — the exact
    // drift the paragraph above predicted. The repair is the one it prescribes,
    // not a looser code: every channel but one is present, so the failure stays
    // singular. **Every channel added from here owes this fixture a line**, and
    // that cost is what a compile-fail proof buys — `typecheck` cannot see
    // inside a string, which is the whole point and also the whole price.
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { ok, asDocVersion } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: '1.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
  'app.ocrLanguages': () => Promise.resolve(ok({ languages: [] })),
  'app.fontFamilies': () => Promise.resolve(ok({ listed: false, families: [], more: 0 })),
  'app.bundledFace': () => Promise.resolve(ok({ bytes: new Uint8Array([0, 1, 0]) })),
  'app.components': () => Promise.resolve(ok({ components: [] })),
  'app.prepareEditing': () => Promise.resolve(ok({ started: false })),
  'app.releaseMemory': () => Promise.resolve(ok({ kind: 'nothing-to-release' })),
  'app.rendererEnded': () => Promise.resolve(ok({ kind: 'none' })),
  'document.held': () => Promise.resolve(ok({ documents: [] })),
  'app.reviewPrompt': () => Promise.resolve(ok({ asks: 'nothing' })),
  'app.review': () => Promise.resolve(ok({ opened: false })),
  'document.open': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.recent': () =>
    Promise.resolve(ok({ entries: [], lastExitClean: true, lastSession: [] })),
  'document.recentPreview': () => Promise.resolve(ok({ kind: 'none' as const })),
  'document.clearRecent': () => Promise.resolve(ok({ cleared: 0 })),
  'document.openRecent': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'document.close': () => Promise.resolve(ok({ closed: true })),
  'document.unsaved': () => Promise.resolve(ok({ unsaved: true })),
  'document.unlock': () => Promise.resolve(ok({ kind: 'not-locked' as const })),
  'document.sign': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signatures': () => Promise.resolve(ok({ signatures: [], unreadable: false, fileChanged: false })),
  'document.saveSignedVersion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signedVersionVerifies': () => Promise.resolve(ok({ verifies: false })),
  'document.certification': () => Promise.resolve(ok({ certification: null, signed: false })),
  'document.undo': () => Promise.resolve(ok({ kind: 'nothing-to-undo' as const })),
  'document.redo': () => Promise.resolve(ok({ kind: 'nothing-to-redo' as const })),
  'document.save': () => Promise.resolve(ok({ kind: 'write-failed' as const, cause: 'unknown' as const })),
  'document.deleteHeldCopies': () => Promise.resolve(ok({ held: [] })),
  'document.extract': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'docusign.send': () => Promise.resolve(ok({ kind: 'no-integration-key' as const })),
  'docusign.retrieve': () => Promise.resolve(ok({ kind: 'nothing-sent' as const })),
  'document.snapshotRegion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.importFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.flatFieldCandidates': () =>
    Promise.resolve(ok({ version: asDocVersion(1), candidates: [], truncated: false, alreadyFields: 0 })),
  'document.formFieldProperties': () => Promise.resolve(ok({ version: asDocVersion(1), fields: [] })),
  'document.buttonActions': () => Promise.resolve(ok({ version: asDocVersion(1), steps: null })),
  'document.openButtonLink': () => Promise.resolve(ok({ kind: 'opened' })),
  'document.submitButtonForm': () => Promise.resolve(ok({ kind: 'sent' })),
  'document.openButtonFile': () => Promise.resolve(ok({ kind: 'absent' })),
  'document.textBlocks': () =>
    Promise.resolve(ok({ version: asDocVersion(1), blocks: [], next: null, truncated: false, formsLeft: { deeper: false, more: false, unnamed: false }, unaddressable: 0, rewrite: 'objects' as const })),
  'document.blockFaces': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], runs: [] })),
  'document.pageObjects': () =>
    Promise.resolve(ok({ version: asDocVersion(1), objects: [], next: null, truncated: false })),
  'document.renderPage': ({ width, height }) =>
    Promise.resolve(
      ok({ version: asDocVersion(1), width, height, png: new Uint8Array([0x89, 0x50]) }),
    ),
  'document.split': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPageImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportText': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportWord': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPowerPoint': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportExcel': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.print': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.email': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.exportPdfa': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.curvesNotice': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.convertTextToCurves': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.optimizeMeasure': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.optimize': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.saveCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.workOnCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.fileAccess': () => Promise.resolve(ok({ access: 'writable' as const })),
  'document.newerOf': () => Promise.resolve(ok({ newer: 'neither' as const })),
  'document.insertImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCsv': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'work.progress': () => Promise.resolve(ok({ kind: 'idle' as const })),
  'work.cancel': () => Promise.resolve(ok({ cancelled: false })),
  'document.newFromOffice': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCapture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.openFromUrl': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.appendMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editPageExternally': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.awaitExternalEdit': () => Promise.resolve(ok({ kind: 'ended' as const })),
  'document.reimportExternalEdit': () => Promise.resolve(ok({ kind: 'no-edit' as const })),
  'document.placeImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.placeSignature': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.list': () => Promise.resolve(ok({ entries: [] })),
  'library.picture': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'library.addPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.keepSignature': () => Promise.resolve(ok({ kind: 'full' as const, limit: 16 })),
  'signature.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'watermark.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.pageWordBoxes': () => Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false })),
  'library.remove': () => Promise.resolve(ok({ removed: false })),
  'document.placeBarcode': () => Promise.resolve(ok({ kind: 'refused' as const })),
  'document.exportAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.accessibilityCheck': () =>
    Promise.resolve(ok({ version: asDocVersion(1), rules: [], humanChecks: [] })),
  'document.importAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.copyAnnotations': () => Promise.resolve(ok({ kind: 'nothing-copyable' as const })),
  'document.annotationWords': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.openLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.pasteAnnotations': () => Promise.resolve(ok({ kind: 'empty' as const })),
  'document.pageBarcodes': () =>
    Promise.resolve(ok({ version: asDocVersion(1), barcodes: [], truncated: false })),
  'document.readRange': ({ begin, end }) =>
    Promise.resolve(ok({ kind: 'bytes' as const, bytes: new Uint8Array(end - begin) })),
  'document.viewModel': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, rotations: [0], direction: 'L2R' as const })),
  'document.searchPage': () =>
    Promise.resolve(ok({ version: asDocVersion(1), matches: [], truncated: false })),
  'document.pageTextLayer': () =>
    Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false, kind: 'empty', ownLayer: 'none' })),
  'document.pageWordCount': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), words: 0, characters: 0, charactersNoSpaces: 0, lines: 0, cjkCharacters: 0 }),
    ),
  'document.pageStructure': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), nodes: [], truncated: false, untaggedLines: 0, images: 0 }),
    ),
  'document.pageTables': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, tables: [], truncated: false })),
  'document.pageAdjustment': () => Promise.resolve(ok({ version: asDocVersion(1), outcome: 'changes' })),
  'document.pageLinks': () => Promise.resolve(ok({ version: asDocVersion(1), links: [], next: null, truncated: false })),
  'document.destinations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), destinations: [], next: null, truncated: false })),
  'document.layers': () => Promise.resolve(ok({ version: asDocVersion(1), layers: [], next: null, truncated: false })),
  'document.fonts': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], truncated: false })),
  'document.information': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        information: {
          fields: { title: '', author: '', subject: '', keywords: '', created: null, modified: null },
          has: { info: false, xmp: false },
          creator: null,
          producer: null,
          format: 'PDF-1.7',
          encryption: 'None',
          permissions: { print: true, copy: true, edit: true, annotate: true },
          pageCount: 1,
          firstPage: { width: 612, height: 792 },
          permanentId: null,
        },
      }),
    ),
  'document.pageMarks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        marks: {
          watermark: { pages: null, settings: null, others: 0, inline: 0 },
          headerFooter: { pages: null, settings: null, others: 0, inline: 0 },
          bates: { pages: null, settings: null, others: 0, inline: 0 },
          older: 0,
        },
      }),
    ),
  'document.annotations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), annotations: [], next: null, truncated: false })),
  'document.formFields': () =>
    Promise.resolve(ok({ version: asDocVersion(1), fields: [], next: null, truncated: false })),
  'document.duplicatePages': () =>
    Promise.resolve(ok({ version: asDocVersion(1), groups: [], truncated: false })),
  'settings.load': () => Promise.resolve(ok({ stored: {} })),
  'settings.save': () => Promise.resolve(ok({ stored: true as const })),
  'ai.models': () => Promise.resolve(ok({ source: 'fallback', models: [] })),
  'ai.models.held': () => {
    const none = { source: 'fallback' as const, models: [] };
    return Promise.resolve(ok({ anthropic: none, openai: none, gemini: none, mistral: none, xai: none, 'azure-openai': none, openrouter: none, groq: none, perplexity: none, deepseek: none }));
  },
  'ai.checkKey': () => Promise.resolve(ok({ accepted: false, problem: 'unauthorised' })),
  'ai.history.save': () => Promise.resolve(ok({ saved: false, conversation: null })),
  'ai.history.clear': () => Promise.resolve(ok({ cleared: 0 })),
  'ai.history.note': () => Promise.resolve(ok({ show: false })),
  'ai.history.clearFile': () => Promise.resolve(ok({})),
  'ai.history.list': () => Promise.resolve(ok({ conversations: [], next: null })),
  'ai.history.read': () => Promise.resolve(ok({ conversation: null })),
  'ai.history.remove': () => Promise.resolve(ok({ removed: false })),
  'window.copyText': () => Promise.resolve(ok({ copied: false })),
  'app.openWebPage': () => Promise.resolve(ok({ opened: false })),
  'app.openStore': () => Promise.resolve(ok({ opened: false })),
  'app.updateStatus': () => Promise.resolve(ok({ status: { kind: 'dormant' } })),
  'document.openWaiting': () => Promise.resolve(ok({ opened: [] })),
  'document.openSeveral': () => Promise.resolve(ok({ opened: [] })),
  'app.acknowledgeSecurityUpdate': () => Promise.resolve(ok({ acknowledged: false })),
  'settings.export': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'settings.import': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'ai.ask': () => Promise.resolve(ok({ started: false, sent: null })),
  'ai.attach': () => Promise.resolve(ok({ files: [], dropped: 0 })),
  'ai.stop': () => Promise.resolve(ok({ stopped: false })),
  'ai.openSource': () => Promise.resolve(ok({ opened: false })),
  'ai.translatePage': () => Promise.resolve(ok({ kind: 'nothing-to-translate' as const })),
  'ai.translateText': () => Promise.resolve(ok({ kind: 'translated' as const, text: '' })),
  'document.openBarcodeLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.saveBarcodeContact': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.listBackups': () => Promise.resolve(ok({ kind: 'listed' as const, versions: [] })),
  'document.restoreBackup': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.adoptOldBackups': () => Promise.resolve(ok({ kind: 'adopted' as const, moved: 0 })),
  'app.clearBackups': () => Promise.resolve(ok({ kind: 'cleared' as const, removed: 0 })),
  'cloud.status': () => Promise.resolve(ok({ providers: [] })),
  'cloud.signIn': () => Promise.resolve(ok({ kind: 'done' })),
  'cloud.signOut': () => Promise.resolve(ok({ state: 'signed-out' })),
  'cloud.list': () => Promise.resolve(ok({ kind: 'listed', files: [] })),
  'cloud.open': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.pick': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.saveBack': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.access': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.uploadCopy': () => Promise.resolve(ok({ kind: 'done' })),
  'settings.loadSecrets': () => Promise.resolve(ok({ stored: [], available: false })),
  'settings.saveSecret': () => Promise.resolve(ok({ stored: true as const })),
  'log.reveal': () => Promise.resolve(ok({ revealed: true })),
  'file.reveal': () => Promise.resolve(ok({ revealed: true })),
  'crashReport.pending': () => Promise.resolve(ok({ report: null })),
  'crashReport.share': () => Promise.resolve(ok({ outcome: 'unavailable' as const })),
  'crashReport.dismiss': () => Promise.resolve(ok({ dismissed: true })),
  'window.titleBarOverlay': () => Promise.resolve(ok({ applied: true })),
  'window.close': () => Promise.resolve(ok({ closing: true })),
  'window.edit': () => Promise.resolve(ok({ done: true })),
  'window.closeListening': () => Promise.resolve(ok({ acknowledged: true })),
  'spelling.dictionary': () =>
    Promise.resolve(
      ok({
        kind: 'dictionary' as const,
        language: 'en' as const,
        affix: new Uint8Array(),
        words: new Uint8Array(),
      }),
    ),
};
`,
  },
  {
    name: 'a handler map with an undeclared channel does not compile',
    expect: 'reject',
    code: 'TS2353',
    // Same shape as its sibling above: anchored on the target type, so it
    // cannot drift into matching another case's diagnostic later.
    because: /''app\.notDeclared'' does not exist in type 'Handlers</u,
    notBecause: null,
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { ok } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: '1.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
  'app.notDeclared': () => Promise.resolve(ok({})),
};
`,
  },
  {
    name: 'a handler returning the wrong result shape does not compile',
    expect: 'reject',
    code: 'TS2322',
    // Anchored INSIDE the Result — `value.version`, not `version`. A handler
    // returns `Result<T, …>` rather than `T`, so the payload's own fields are
    // one level down and a matcher anchored at the top level would pass on the
    // outer "not assignable to Result" line, which every wrong shape produces.
    because: /The types of 'value\.version' are incompatible/u,
    // `installChannel` is quoted in the summary and is not the reason.
    notBecause: /installChannel/u,
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { ok } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: 1, installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
};
`,
  },
  {
    name: 'a handler returning an undeclared enum member does not compile',
    expect: 'reject',
    code: 'TS2322',
    because: /The types of 'value\.installChannel' are incompatible/u,
    notBecause: /'version'/u,
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { ok } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: '1.0.0', installChannel: 'beta', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
};
`,
  },
  {
    name: 'a handler may not report a failure its channel did not declare',
    expect: 'reject',
    code: 'TS2322',
    // `app.info` declares no failure codes, so `DeclaredFailure<never>` is
    // uninhabited and its handler can only succeed. `internal` is the sharpest
    // thing to try here: it is the one code that exists on every channel, and a
    // handler still may not produce it — it means "a diagnostic was withheld",
    // and a handler has nowhere to withhold one to (ADR-0009, 2026-08-19).
    //
    // THE ERROR, not its code, is what meets `never` since ADR-0169: a failure
    // type became a union of members (a detailed code is one), so a channel
    // declaring none gives `never` for the whole error where it gave
    // `{ code: never }`. Anchored on `error` so this cannot be the delete case's
    // reason below, which is an object meeting `never` at the top level.
    because: /Types of property 'error' are incompatible\.\s+Type '\{…\}' is not assignable to type 'never'/u,
    notBecause: null,
    source: `
import type { ContractHandlers } from '@monstera/contract';
import { err } from '@monstera/shared';
export const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(err({ code: 'internal' })),
};
`,
  },
  {
    // REWRITTEN 2026-11-12 FOR ADR-0294, and this was the case below until then: *a client stub missing a channel does
    // not compile*, its fixture every channel but `document.execute`, its reason that channel missing in `ClientApi<`.
    // That kept the browser shim honest while the shim wrote its client by hand. It no longer does: it builds through
    // `clientOver` from its handler map, whose every channel the handler case above requires. What the type now holds is
    // that NO client is written by hand, so the fixture has EVERY channel and is refused for the one thing it cannot
    // name: the mark only `closedHereClient` sets. A literal one channel short still fails, for both reasons at once,
    // which TypeScript reports under another code; that is not what this case is about any more.
    name: 'a client written by hand does not compile, even with every channel: only clientOver builds one (ADR-0294)',
    expect: 'reject',
    // TS2322, the assignment to the intersection, with the missing mark beneath it; the reason below pins the mark.
    code: 'TS2322',
    // STOPS AT THE TYPE CONSTRUCTOR, as its handler sibling above already did.
    // It used to require `'ClientApi<{…}>'` with the closing bracket, and that
    // broke the day `document.undo` landed — not because the reason changed,
    // but because the dump grew past tsc's printer limit and was TRUNCATED, so
    // the elision pass that handles truncation consumed the `>` along with the
    // content it replaced.
    //
    // Matching the bracket was asserting a property of tsc's line-length
    // budget. What this case is about is which type demanded the member, and
    // `ClientApi<` pins that exactly. The depth control below is untouched and
    // is what still fires if elision stops handling nesting.
    // THE BRAND, by its own name: every channel is present, so the one missing member is the mark (ADR-0294).
    because: /Property '\[BUILT\]' is missing in type /u,
    // THE NESTED-DUMP CONTROL, and it needed no synthetic fixture — this
    // diagnostic already nests: `ClientApi<{ … Channel<ZodObject<{ … }>> }>`.
    // Collapsing only the innermost level leaves `installChannel` visible in
    // the reason text, so this fires the moment the elision stops handling
    // depth.
    notBecause: /installChannel/u,
    // This is what keeps the browser shim honest. A shim that has drifted from
    // the contract would otherwise pass its own tests while proving nothing
    // about the real application.
    // One channel short, for the same reason as its handler sibling: an empty
    // stub is missing every channel and TypeScript reports a LIST under a
    // different code, naming nothing in particular. `document.open` is present
    // here for that reason and not as decoration — see the handler fixture for
    // what happened the day it landed.
    source: `
import type { ContractClient } from '@monstera/contract';
import { ok, err, asDocVersion } from '@monstera/shared';
export const shim: ContractClient = {
  'document.execute': () => Promise.resolve(err({ code: 'document-busy' as const })),
  'app.info': () => Promise.resolve(ok({ version: '1.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
  'app.ocrLanguages': () => Promise.resolve(ok({ languages: [] })),
  'app.fontFamilies': () => Promise.resolve(ok({ listed: false, families: [], more: 0 })),
  'app.bundledFace': () => Promise.resolve(ok({ bytes: new Uint8Array([0, 1, 0]) })),
  'app.components': () => Promise.resolve(ok({ components: [] })),
  'app.prepareEditing': () => Promise.resolve(ok({ started: false })),
  'app.releaseMemory': () => Promise.resolve(ok({ kind: 'nothing-to-release' })),
  'app.rendererEnded': () => Promise.resolve(ok({ kind: 'none' })),
  'document.held': () => Promise.resolve(ok({ documents: [] })),
  'app.reviewPrompt': () => Promise.resolve(ok({ asks: 'nothing' })),
  'app.review': () => Promise.resolve(ok({ opened: false })),
  'document.open': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.recent': () =>
    Promise.resolve(ok({ entries: [], lastExitClean: true, lastSession: [] })),
  'document.recentPreview': () => Promise.resolve(ok({ kind: 'none' as const })),
  'document.clearRecent': () => Promise.resolve(ok({ cleared: 0 })),
  'document.openRecent': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'document.close': () => Promise.resolve(ok({ closed: true })),
  'document.unsaved': () => Promise.resolve(ok({ unsaved: true })),
  'document.unlock': () => Promise.resolve(ok({ kind: 'not-locked' as const })),
  'document.sign': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signatures': () => Promise.resolve(ok({ signatures: [], unreadable: false, fileChanged: false })),
  'document.saveSignedVersion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.signedVersionVerifies': () => Promise.resolve(ok({ verifies: false })),
  'document.certification': () => Promise.resolve(ok({ certification: null, signed: false })),
  'document.undo': () => Promise.resolve(ok({ kind: 'nothing-to-undo' as const })),
  'document.redo': () => Promise.resolve(ok({ kind: 'nothing-to-redo' as const })),
  'document.save': () => Promise.resolve(ok({ kind: 'write-failed' as const, cause: 'unknown' as const })),
  'document.deleteHeldCopies': () => Promise.resolve(ok({ held: [] })),
  'document.extract': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'docusign.send': () => Promise.resolve(ok({ kind: 'no-integration-key' as const })),
  'docusign.retrieve': () => Promise.resolve(ok({ kind: 'nothing-sent' as const })),
  'document.snapshotRegion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.importFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.flatFieldCandidates': () =>
    Promise.resolve(ok({ version: asDocVersion(1), candidates: [], truncated: false, alreadyFields: 0 })),
  'document.formFieldProperties': () => Promise.resolve(ok({ version: asDocVersion(1), fields: [] })),
  'document.buttonActions': () => Promise.resolve(ok({ version: asDocVersion(1), steps: null })),
  'document.openButtonLink': () => Promise.resolve(ok({ kind: 'opened' })),
  'document.submitButtonForm': () => Promise.resolve(ok({ kind: 'sent' })),
  'document.openButtonFile': () => Promise.resolve(ok({ kind: 'absent' })),
  'document.textBlocks': () =>
    Promise.resolve(ok({ version: asDocVersion(1), blocks: [], next: null, truncated: false, formsLeft: { deeper: false, more: false, unnamed: false }, unaddressable: 0, rewrite: 'objects' as const })),
  'document.blockFaces': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], runs: [] })),
  'document.pageObjects': () =>
    Promise.resolve(ok({ version: asDocVersion(1), objects: [], next: null, truncated: false })),
  'document.renderPage': ({ width, height }) =>
    Promise.resolve(
      ok({ version: asDocVersion(1), width, height, png: new Uint8Array([0x89, 0x50]) }),
    ),
  'document.split': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPageImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportText': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportWord': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPowerPoint': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportExcel': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.print': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.email': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.exportPdfa': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.curvesNotice': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.convertTextToCurves': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.optimizeMeasure': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.optimize': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.saveCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.workOnCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.fileAccess': () => Promise.resolve(ok({ access: 'writable' as const })),
  'document.newerOf': () => Promise.resolve(ok({ newer: 'neither' as const })),
  'document.insertImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCsv': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'work.progress': () => Promise.resolve(ok({ kind: 'idle' as const })),
  'work.cancel': () => Promise.resolve(ok({ cancelled: false })),
  'document.newFromOffice': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCapture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.openFromUrl': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.appendMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editPageExternally': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.awaitExternalEdit': () => Promise.resolve(ok({ kind: 'ended' as const })),
  'document.reimportExternalEdit': () => Promise.resolve(ok({ kind: 'no-edit' as const })),
  'document.placeImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.placeSignature': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.list': () => Promise.resolve(ok({ entries: [] })),
  'library.picture': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'library.addPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.keepSignature': () => Promise.resolve(ok({ kind: 'full' as const, limit: 16 })),
  'signature.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'watermark.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.pageWordBoxes': () => Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false })),
  'library.remove': () => Promise.resolve(ok({ removed: false })),
  'document.placeBarcode': () => Promise.resolve(ok({ kind: 'refused' as const })),
  'document.exportAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.accessibilityCheck': () =>
    Promise.resolve(ok({ version: asDocVersion(1), rules: [], humanChecks: [] })),
  'document.importAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.copyAnnotations': () => Promise.resolve(ok({ kind: 'nothing-copyable' as const })),
  'document.annotationWords': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.openLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.pasteAnnotations': () => Promise.resolve(ok({ kind: 'empty' as const })),
  'document.pageBarcodes': () =>
    Promise.resolve(ok({ version: asDocVersion(1), barcodes: [], truncated: false })),
  'document.readRange': () =>
    Promise.resolve(ok({ kind: 'bytes' as const, bytes: new Uint8Array(0) })),
  'document.viewModel': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, rotations: [0], direction: 'L2R' as const })),
  'document.searchPage': () =>
    Promise.resolve(ok({ version: asDocVersion(1), matches: [], truncated: false })),
  'document.pageTextLayer': () =>
    Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false, kind: 'empty', ownLayer: 'none' })),
  'document.pageWordCount': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), words: 0, characters: 0, charactersNoSpaces: 0, lines: 0, cjkCharacters: 0 }),
    ),
  'document.pageStructure': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), nodes: [], truncated: false, untaggedLines: 0, images: 0 }),
    ),
  'document.pageTables': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, tables: [], truncated: false })),
  'document.pageAdjustment': () => Promise.resolve(ok({ version: asDocVersion(1), outcome: 'changes' })),
  'document.pageLinks': () => Promise.resolve(ok({ version: asDocVersion(1), links: [], next: null, truncated: false })),
  'document.destinations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), destinations: [], next: null, truncated: false })),
  'document.layers': () => Promise.resolve(ok({ version: asDocVersion(1), layers: [], next: null, truncated: false })),
  'document.fonts': () => Promise.resolve(ok({ version: asDocVersion(1), fonts: [], truncated: false })),
  'document.information': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        information: {
          fields: { title: '', author: '', subject: '', keywords: '', created: null, modified: null },
          has: { info: false, xmp: false },
          creator: null,
          producer: null,
          format: 'PDF-1.7',
          encryption: 'None',
          permissions: { print: true, copy: true, edit: true, annotate: true },
          pageCount: 1,
          firstPage: { width: 612, height: 792 },
          permanentId: null,
        },
      }),
    ),
  'document.pageMarks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        marks: {
          watermark: { pages: null, settings: null, others: 0, inline: 0 },
          headerFooter: { pages: null, settings: null, others: 0, inline: 0 },
          bates: { pages: null, settings: null, others: 0, inline: 0 },
          older: 0,
        },
      }),
    ),
  'document.annotations': () =>
    Promise.resolve(ok({ version: asDocVersion(1), annotations: [], next: null, truncated: false })),
  'document.formFields': () =>
    Promise.resolve(ok({ version: asDocVersion(1), fields: [], next: null, truncated: false })),
  'document.duplicatePages': () =>
    Promise.resolve(ok({ version: asDocVersion(1), groups: [], truncated: false })),
  'settings.load': () => Promise.resolve(ok({ stored: {} })),
  'settings.save': () => Promise.resolve(ok({ stored: true as const })),
  'ai.models': () => Promise.resolve(ok({ source: 'fallback', models: [] })),
  'ai.models.held': () => {
    const none = { source: 'fallback' as const, models: [] };
    return Promise.resolve(ok({ anthropic: none, openai: none, gemini: none, mistral: none, xai: none, 'azure-openai': none, openrouter: none, groq: none, perplexity: none, deepseek: none }));
  },
  'ai.checkKey': () => Promise.resolve(ok({ accepted: false, problem: 'unauthorised' })),
  'ai.history.save': () => Promise.resolve(ok({ saved: false, conversation: null })),
  'ai.history.clear': () => Promise.resolve(ok({ cleared: 0 })),
  'ai.history.note': () => Promise.resolve(ok({ show: false })),
  'ai.history.clearFile': () => Promise.resolve(ok({})),
  'ai.history.list': () => Promise.resolve(ok({ conversations: [], next: null })),
  'ai.history.read': () => Promise.resolve(ok({ conversation: null })),
  'ai.history.remove': () => Promise.resolve(ok({ removed: false })),
  'window.copyText': () => Promise.resolve(ok({ copied: false })),
  'app.openWebPage': () => Promise.resolve(ok({ opened: false })),
  'app.openStore': () => Promise.resolve(ok({ opened: false })),
  'app.updateStatus': () => Promise.resolve(ok({ status: { kind: 'dormant' } })),
  'document.openWaiting': () => Promise.resolve(ok({ opened: [] })),
  'document.openSeveral': () => Promise.resolve(ok({ opened: [] })),
  'app.acknowledgeSecurityUpdate': () => Promise.resolve(ok({ acknowledged: false })),
  'settings.export': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'settings.import': () => Promise.resolve(ok({ kind: 'cancelled' })),
  'ai.ask': () => Promise.resolve(ok({ started: false, sent: null })),
  'ai.attach': () => Promise.resolve(ok({ files: [], dropped: 0 })),
  'ai.stop': () => Promise.resolve(ok({ stopped: false })),
  'ai.openSource': () => Promise.resolve(ok({ opened: false })),
  'ai.translatePage': () => Promise.resolve(ok({ kind: 'nothing-to-translate' as const })),
  'ai.translateText': () => Promise.resolve(ok({ kind: 'translated' as const, text: '' })),
  'document.openBarcodeLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.saveBarcodeContact': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.listBackups': () => Promise.resolve(ok({ kind: 'listed' as const, versions: [] })),
  'document.restoreBackup': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.adoptOldBackups': () => Promise.resolve(ok({ kind: 'adopted' as const, moved: 0 })),
  'app.clearBackups': () => Promise.resolve(ok({ kind: 'cleared' as const, removed: 0 })),
  'cloud.status': () => Promise.resolve(ok({ providers: [] })),
  'cloud.signIn': () => Promise.resolve(ok({ kind: 'done' })),
  'cloud.signOut': () => Promise.resolve(ok({ state: 'signed-out' })),
  'cloud.list': () => Promise.resolve(ok({ kind: 'listed', files: [] })),
  'cloud.open': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.pick': () => Promise.resolve(ok({ kind: 'refused', reason: 'not-configured' })),
  'cloud.saveBack': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.access': () => Promise.resolve(ok({ kind: 'not-from-cloud' })),
  'cloud.uploadCopy': () => Promise.resolve(ok({ kind: 'done' })),
  'settings.loadSecrets': () => Promise.resolve(ok({ stored: [], available: false })),
  'settings.saveSecret': () => Promise.resolve(ok({ stored: true as const })),
  'log.reveal': () => Promise.resolve(ok({ revealed: true })),
  'file.reveal': () => Promise.resolve(ok({ revealed: true })),
  'crashReport.pending': () => Promise.resolve(ok({ report: null })),
  'crashReport.share': () => Promise.resolve(ok({ outcome: 'unavailable' as const })),
  'crashReport.dismiss': () => Promise.resolve(ok({ dismissed: true })),
  'window.titleBarOverlay': () => Promise.resolve(ok({ applied: true })),
  'window.close': () => Promise.resolve(ok({ closing: true })),
  'window.edit': () => Promise.resolve(ok({ done: true })),
  'window.closeListening': () => Promise.resolve(ok({ acknowledged: true })),
  'spelling.dictionary': () =>
    Promise.resolve(
      ok({
        kind: 'dictionary' as const,
        language: 'en' as const,
        affix: new Uint8Array(),
        words: new Uint8Array(),
      }),
    ),
};
`,
  },
  {
    name: 'a renderer type may not hold a filesystem path where a handle is required',
    expect: 'reject',
    code: 'TS2322',
    // The brand's structure lives inside a type dump and is elided, so the
    // anchor is the summary's named type — which survives because a name is not
    // a dump. A case whose only evidence were inside the braces would need a
    // different case, not a relaxed matcher.
    because: /Type 'string' is not assignable to type 'FileHandle'/u,
    notBecause: null,
    // Invariant L2, made structural: FileHandle is branded, so a bare string
    // cannot stand in for one. This is the check that makes "the renderer never
    // holds a path" a compile error rather than a code-review habit.
    source: `
import type { FileHandle } from '@monstera/shared';
export const handle: FileHandle = 'C:/Users/someone/secret.pdf';
`,
  },
  {
    name: 'a minted FileHandle is accepted',
    expect: 'allow',
    // Control for the case above: the brand must admit properly constructed
    // values, or it would forbid the feature rather than the mistake.
    source: `
import { asFileHandle, type FileHandle } from '@monstera/shared';
export const handle: FileHandle = asFileHandle('opaque-token');
`,
  },

  // ---------------------------------------------------------------------------
  // Finding IIII-1. `describeEngineHostGone` decides whether a host death reads
  // as a fault with ONE comparison against a string literal, so the parameter
  // being a declared union rather than `{ code: string }` is the whole of what
  // makes that comparison checkable. This is not testable at runtime: a
  // misspelt code produces a perfectly well-formed ShellFailure carrying the
  // wrong sentence, and no assertion about the returned object distinguishes a
  // typo from a genuine crash report.
  // ---------------------------------------------------------------------------
  {
    name: 'a termination code the runtime does not declare is refused',
    expect: 'reject',
    // TS2820 rather than TS2345, and the difference is the point: 2820 is the
    // SPELLING-SUGGESTION diagnostic. Against the union the compiler answers
    // `Did you mean '"shutdown"'?` — which is precisely the check a structural
    // `{ code: string }` deleted, and it is worth anchoring on the code that
    // says so rather than on a generic argument mismatch.
    code: 'TS2820',
    // Anchored on the literal that was misspelt AND on the member it failed to
    // match, so this cannot be satisfied by an unrelated argument error in the
    // same call — the failure has to be about the code's VALUE.
    because: /Type '"shutdow"' is not assignable to type/u,
    // The word `detail` appears in the same object literal and is correct here;
    // excluding it stops a diagnostic about the other property standing in.
    notBecause: /detail/u,
    source: `
import { describeEngineHostGone } from '@monstera/desktop';
export const failure = describeEngineHostGone({ code: 'shutdow', detail: 'we closed it' });
`,
  },
  {
    name: 'a declared termination code still compiles',
    expect: 'allow',
    // THE CONTROL, and it is the half that matters here. A parameter that
    // rejected everything would satisfy the case above while breaking the
    // caller — and the caller is `onEngineHostEnded`, which passes a real
    // `HostTermination` and is the only thing that ever calls this.
    source: `
import { describeEngineHostGone } from '@monstera/desktop';
export const failure = describeEngineHostGone({ code: 'shutdown', detail: 'we closed it' });
`,
  },

  // ---------------------------------------------------------------------------
  // ADR-0009 §6 and §3a. The command routing table cannot be partial, and
  // neither declaration axis can be omitted or declared without its
  // consequence. None of this is testable at runtime: a command kind with no
  // spec is, at run time, a dispatch that finds nothing.
  // ---------------------------------------------------------------------------
  {
    name: 'a complete command spec table compiles',
    expect: 'allow',
    // THE CONTROL for every command case below. Without it, a broken import or
    // a renamed type would reject all of them and read as total success —
    // which is this file's own stated failure mode.
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
${EDIT_ANNOTATION_TEXT_SPEC}
${REPLY_TO_ANNOTATION_SPEC}
${EDIT_BLOCK_SPEC}
${SET_ANNOTATION_AUTHOR_SPEC}
${PLACE_SIGNATURE_MARK_SPEC}
${PLACE_SIGNATURE_PICTURE_SPEC}
${RESET_FORM_SPEC}
${REMOVE_MARKS_SPEC}
${RESET_WHOLE_FORM_SPEC}
${SHOW_HIDE_FIELDS_SPEC}
${EDIT_OPERATORS_SPEC}
${EDIT_DRAWN_SPEC}
};
`,
  },
  {
    name: 'a spec table missing a command kind does not compile',
    expect: 'reject',
    code: 'TS2741',
    // THE NEWEST KIND IS THE ONE OMITTED, and that is a strengthening rather
    // than bookkeeping. This fixture was `{}` while one command existed, which
    // asks whether an EMPTY table compiles — a question no real commit poses.
    // Omitting the newest kind from an otherwise complete table is what
    // actually happens when a command is added, and it is what §6 exists to
    // catch.
    //
    // SO IT MOVES WITH EACH NEW COMMAND, deliberately: adding one makes this
    // case fail with the wrong property name until the table is filled in and
    // the regex advanced, which is the reminder that a kind was added and the
    // table has to grow. `editTextBlock` on 2026-09-23; `replyToAnnotation` on 2026-09-21;
    // `editAnnotationText` on 2026-09-20; `importAnnotations` on
    // 2026-09-17; `importPageAsLayer` on 2026-09-14; `straightenScans` on
    // 2026-09-13; `promoteFormObjects`
    // and `replaceAllText` on 2026-09-10, and
    // `deletePageObjects` with `placePageObject` and `recolorPageObjects` the
    // same day; `replaceTextObject` on 2026-09-09;
    // `importFormData` and `createFormField` on 2026-09-08;
    // `flattenFormFields`, `deleteFormFields`,
    // `fillFormField`, `placeImage` and
    // `styleAnnotation` on 2026-09-07; `addLink`,
    // `placeAnnotation` and `removeAnnotation` on 2026-09-06; `addAnnotation`,
    // `replacePage`, `mergeDocument`, `generateToc`, `insertImagePage` (removed 2026-10-17),
    // `resizePages`, `setPageBackground` and
    // `setPageTransition` on 2026-09-05; `batesNumberPages`, `headerFooterPages`,
    // `watermarkPages`, `cropPages`, `insertBlankPage`, `swapPages`,
    // `duplicatePage` and `deletePages` on 2026-09-04, `movePage` on
    // 2026-09-03, `setLayerVisibility` before.
    //
    // IT FIRED AS DESIGNED on `watermarkPages` and reported TS2739 rather than
    // TS2741 — two properties missing rather than one, because the table had
    // not yet grown by the previous kind either. That is the case doing its
    // job: the wrong code is what says *a kind was added and nobody filled the
    // table in*, and the repair is to complete it up to the newest one. It fired
    // the same way on `importPageAsLayer`, TS2739 naming it and `straightenScans`.
    // AND AGAIN on `editAnnotationText` (2026-09-20), TS2739 naming it and
    // `importAnnotations` — three for three, which is the case working rather
    // than a nuisance: the wrong code is the reminder. FOUR for four on
    // `replyToAnnotation` (2026-09-21), TS2739 naming it and
    // `editAnnotationText`, for the same reason each time: the table had not
    // grown by the previous kind either. FIVE for five on `setAnnotationAuthor`
    // (2026-09-24): TS2739 naming it and `editTextBlock`, which this table had
    // been omitting as the newest. SIX for six on `placeSignatureMark` and `placeSignaturePicture` (2026-10-02):
    // TS2739 naming both and `setAnnotationAuthor`, which this table had been omitting as the newest. SEVEN for seven on
    // `resetForm` (2026-10-14): TS2739 naming it and `placeSignaturePicture`, which this table had been omitting. EIGHT for
    // eight on `placeDrawnObject` the same day (ADR-0240): TS2739 naming it and `resetForm`. NINE for nine on
    // `placePageObjects` the same day again (ADR-0242): TS2739 naming it and `placeDrawnObject`. `arrangePageObject`
    // (ADR-0244) followed it the same day, and the table was grown by `placePageObjects` before it was omitted.
    // TEN for ten on `removePageMarks` (2026-10-15, ADR-0246): TS2739 naming it and `arrangePageObject`.
    // ELEVEN for eleven on `resetWholeForm` (2026-10-21, the owner's R23): TS2739 naming it and `removePageMarks`.
    // TWELVE for twelve on `showHideFields` (2026-10-22, ADR-0259): TS2739 naming it and `resetWholeForm`.
    // THIRTEEN for thirteen on `editDrawnObject` (2026-10-23, ADR-0264): TS2739 naming it and `showHideFields`.
    because:
      /Property 'editDrawnObject' is missing in type '\{…\}' but required in type 'CommandSpecs'/u,
    notBecause: null,
    // §6: omit a kind and it does not compile. This is the case that makes the
    // table exhaustive by construction rather than by review.
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
${EDIT_ANNOTATION_TEXT_SPEC}
${REPLY_TO_ANNOTATION_SPEC}
${EDIT_BLOCK_SPEC}
${SET_ANNOTATION_AUTHOR_SPEC}
${PLACE_SIGNATURE_MARK_SPEC}
${PLACE_SIGNATURE_PICTURE_SPEC}
${RESET_FORM_SPEC}
${REMOVE_MARKS_SPEC}
${RESET_WHOLE_FORM_SPEC}
${SHOW_HIDE_FIELDS_SPEC}
${EDIT_OPERATORS_SPEC}
};
`,
  },
  {
    name: 'a spec table with an unrouted command kind does not compile',
    expect: 'reject',
    code: 'TS2353',
    because: /'notDeclared' does not exist in type 'CommandSpecs'/u,
    notBecause: /rotatePages|setLayerVisibility|movePage/u,
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
  notDeclared: {
    kind: 'notDeclared',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
};
`,
  },
  {
    name: 'a spec that omits the reproducibility axis does not compile',
    expect: 'reject',
    code: 'TS2322',
    // Both axis names appear in this diagnostic's SUMMARY, because the summary
    // quotes the whole offending type. Only the reason line says which is
    // actually missing.
    because: /is missing the following properties from type '\{…\}': reproducible, replay/u,
    notBecause: /invertible/u,
    // §3a exists BEFORE any command does, because retrofitting it rewrites the
    // log rather than extending it. A spec that forgets the axis is the
    // retrofit arriving one command at a time.
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    // PRESENT, so the omission this case names is the ONLY one. Without it the
    // spec is missing two axes and TypeScript reports whichever it reaches
    // first -- which was the sources axis the moment ADR-0040 landed, and the
    // case would then have gone on passing while proving something else.
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
};
`,
  },
  {
    name: 'a spec that omits the invertibility axis does not compile',
    expect: 'reject',
    code: 'TS2322',
    because: /is missing the following properties from type '\{…\}': invertible, undo/u,
    notBecause: /reproducible/u,
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
};
`,
  },
  {
    name: 'a non-reproducible spec claiming intent replay does not compile',
    expect: 'reject',
    code: 'TS2322',
    // `replay`, NOT `reproducible`. Both names sit in the summary; only this
    // one is the reason. Swapping this regex with the invertibility case's must
    // turn both red — see the resolution test at the head of `main`.
    because: /Types of property 'replay' are incompatible/u,
    notBecause: /reproducible/u,
    // §3a's sentence AS A TYPE: a command that cannot reproduce itself records
    // its EFFECT, and replay re-applies the stored effect rather than re-running
    // the operation. Declaring the axis without its consequence is what this
    // forbids — signing, OCR and AI all land here.
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: true,
    undo: 'inverse',
    reproducible: false,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
};
`,
  },
  {
    name: 'a non-invertible spec claiming inverse undo does not compile',
    expect: 'reject',
    code: 'TS2322',
    because: /Types of property 'undo' are incompatible/u,
    notBecause: /invertible/u,
    // §4 spends this: a non-invertible command without a checkpoint is
    // unrepresentable. Letting `invertible: false` sit beside `undo: 'inverse'`
    // is how a checkpoint quietly becomes optional.
    source: `
import type { CommandSpecs } from '@monstera/kernel';
${SPEC_IMPORTS}
export const specs: CommandSpecs = {
  rotatePages: {
    kind: 'rotatePages',
    writer: 'mupdf',
    apply: applyRotatePages,
    capture: captureRotatePages,
    invert: invertRotatePages,
    invertible: false,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    reads: 'none',
  },
${LAYER_SPEC}
${MOVE_SPEC}
${DELETE_SPEC}
${DUPLICATE_SPEC}
${SWAP_SPEC}
${INSERT_SPEC}
${CROP_SPEC}
${WATERMARK_SPEC}
${HEADER_FOOTER_SPEC}
${BATES_SPEC}
${TRANSITION_SPEC}
${BACKGROUND_SPEC}
${RESIZE_SPEC}
${DESKEW_SPEC}
${ENHANCE_SPEC}
${OCR_SPEC}
${TOC_SPEC}
${MERGE_SPEC}
${REPLACE_SPEC}
${ANNOTATION_SPEC}
${REMOVE_SPEC}
${PLACE_SPEC}
${LINK_SPEC}
${STYLE_SPEC}
${PLACE_IMAGE_SPEC}
${FILL_SPEC}
${DELETE_FIELDS_SPEC}
${FLATTEN_SPEC}
${PROTECT_SPEC}
${REDACT_SPEC}
${MARK_MATCHES_SPEC}
${SANITIZE_SPEC}
${DOCUMENT_INFORMATION_SPEC}
${SIGN_SPEC}
${CREATE_FIELD_SPEC}
${EDIT_FIELD_SPECS}
${IMPORT_DATA_SPEC}
${REPLACE_TEXT_SPEC}
${REPLACE_ALL_SPEC}
${REPLACE_AT_SPEC}
${PROMOTE_SPEC}
${SCAN_SPEC}
${IMPORT_LAYER_SPEC}
${IMPORT_ANNOTATIONS_SPEC}
};
`,
  },
  {
    name: 'a non-invertible, non-reproducible spec compiles when both consequences are named',
    expect: 'allow',
    // Control for the two rejections above. The axes must ADMIT the honest
    // combination — flatten, redact and OCR are exactly this shape — or the
    // type would forbid the feature rather than the mistake.
    source: `
import type { CommandSpec } from '@monstera/kernel';
import { applyRotatePages, captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  apply: applyRotatePages,
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: false,
  undo: 'checkpoint',
  reproducible: false,
  replay: 'stored-effect',
  sources: 'none',
  reads: 'none',
};
`,
  },
  {
    name: 'a command carrying a non-quarter-turn rotation does not compile',
    expect: 'reject',
    code: 'TS2322',
    // Atomic: one line, no continuation, so the message IS the reason.
    //
    // The member ORDER in the printed union is the compiler's and not ours, and
    // it moves when the COMMAND UNION changes even though this command's own
    // type does not: `1 | 3 | 2` while `rotatePages` was the only kind, then
    // `2 | 3 | 1` with `setLayerVisibility`, `3 | 1 | 2` with `movePage`
    // (TypeScript 6.0.3, 2026-09-03), and `2 | 3 | 1` again since decision D's
    // page sets joined the command types (2026-09-30) — no kind added, so the
    // order also moves with the types a command is built from.
    //
    // The order is the order the member types were CREATED in the program,
    // which is why it moved with the types around the command. Since ADR-0245
    // every case shares one program, so it moves with the other CASES too —
    // measured: `2 | 3 | 1` alone, `1 | 2 | 3` among the sixty-three.
    //
    // So the anchor is the SET, spelt as its six orders. That is exactly as
    // narrow as one order — every order of {1, 2, 3} is the same union — and
    // narrower than a character class, which would also match `1 | 1 | 2`, a
    // union this command's type never had (the reason the order was once
    // pinned instead).
    because: /Type '45' is not assignable to type '(?:1 \| 2 \| 3|1 \| 3 \| 2|2 \| 1 \| 3|2 \| 3 \| 1|3 \| 1 \| 2|3 \| 2 \| 1)'/u,
    // Atomic and scalar: the quoted types are `45` and the literal union, so
    // there is no second property name in reach.
    notBecause: null,
    // MuPDF stores /Rotate 45 verbatim (ADR-0006), so a degrees-typed command
    // would let an arbitrary angle reach the page tree. Making the wire type
    // incapable of carrying 45 means nothing downstream has to reject one.
    source: `
import type { Command } from '@monstera/contract';
export const command: Command = { kind: 'rotatePages', pages: [0], quarterTurns: 45 };
`,
  },
  {
    name: 'A SOURCES-ONE SPEC TAKES A SECOND SESSION, and that compiles',
    expect: 'allow',
    // ADR-0040 Decision 4's whole claim, in the direction that must SUCCEED.
    // Every other case here is a refusal, and a refusal-only set is satisfied
    // by an axis that rejects everything — the shape audit item 4's negative
    // probes are about. This is the one that says the capability exists.
    source: `
import type { CommandOfKind } from '@monstera/contract';
import type { CommandSpec, MupdfSession } from '@monstera/kernel';
import { captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'one',
  reads: 'none',
  apply: (
    _target: MupdfSession,
    _command: CommandOfKind<'rotatePages'>,
    _sources: readonly [MupdfSession],
  ) => Promise.resolve(),
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'A SOURCES-SEVERAL SPEC TAKES A NON-EMPTY LIST OF SESSIONS, and that compiles',
    expect: 'allow',
    // ADR-0152's capability, in the direction that must SUCCEED, for the case above's reason: the reject case below
    // is satisfied by an axis that refuses every `'several'` apply.
    source: `
import type { CommandOfKind } from '@monstera/contract';
import type { CommandSpec, MupdfSession } from '@monstera/kernel';
import { captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'several',
  reads: 'none',
  apply: (
    _target: MupdfSession,
    _command: CommandOfKind<'rotatePages'>,
    _sources: readonly [MupdfSession, ...MupdfSession[]],
  ) => Promise.resolve(),
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'but a spec declaring sources SEVERAL may not supply an apply that takes exactly ONE',
    expect: 'reject',
    code: 'TS2322',
    // THE TUPLE IS WHAT HOLDS THE COUNT (ADR-0152 Decision 2). An apply written for one source and declared for several
    // would read the first document and drop the rest, which is a merge of one file reading as a merge of three. The
    // fixture is the allow case above with the third parameter narrowed, so only the count can refuse it.
    because: /_sources: readonly \[MupdfSession\]\) => Promise<void>/u,
    notBecause: null,
    source: `
import type { CommandOfKind } from '@monstera/contract';
import type { CommandSpec, MupdfSession } from '@monstera/kernel';
import { captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'several',
  reads: 'none',
  apply: (
    _target: MupdfSession,
    _command: CommandOfKind<'rotatePages'>,
    _sources: readonly [MupdfSession],
  ) => Promise.resolve(),
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'LIMIT: sources ONE does not force the apply to ACCEPT a source, and that is TypeScript',
    expect: 'allow',
    // THE AXIS BINDS IN ONE DIRECTION ONLY, and this case exists so the next
    // reader does not assume the other. A two-parameter function is assignable
    // to a three-parameter signature — TypeScript permits a handler that
    // ignores arguments it was passed — so a spec may declare `sources: 'one'`
    // and supply an apply that never looks at the source. It compiles, here,
    // deliberately recorded rather than asserted away.
    //
    // What that costs: a merge whose apply ignored its second document would
    // type-check.
    //
    // **THE GUARD IS `packages/kernel/src/pageMerge.test.ts`, and it exists as
    // of 2026-09-05.** This comment named "the row's own kernel proof" while no
    // row declared `sources: 'one'`, so it pointed at a guard in the future
    // tense — an allowance vouched for by something that had not been written.
    // `mergeDocument` was that row until ADR-0152 made it `'several'`, where an
    // apply ignoring its list type-checks the same way, and its case is
    // `THE CASE: every merged page names the node that lists it as its parent`,
    // which fails if the apply does not read its sources because there is then
    // nothing grafted to check. Two rows declare `'one'` now: `replacePage`,
    // whose cases in the same file assert the source's page widths in the
    // target, and `importPageAsLayer`, whose guard is
    // `packages/kernel/src/pageLayerImport.test.ts`.
    //
    // That file also measured why a weaker guard would not do: on 2026-09-05
    // (238cf2f1), replacing the engine call with the rejected one left ELEVEN
    // of its then thirteen cases green, including the rotation case. A document effect is where the
    // wired-tools rule puts the burden, and *which* effect you assert is the
    // whole question.
    //
    // The reverse direction IS a compile error and the case below is it, so the
    // pair says exactly which half the type system holds.
    source: `
import type { CommandSpec } from '@monstera/kernel';
import { applyRotatePages, captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'one',
  reads: 'none',
  apply: applyRotatePages,
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'THE TWO AXES COMPOSE: sources ONE and reads OUTLINE give a four-parameter apply',
    expect: 'allow',
    // THE CASE THAT WOULD HAVE FAILED BEFORE 2026-09-05, which is what makes it
    // worth its place rather than a restatement of its two neighbours.
    //
    // `Apply` used to end its conditional at `S extends 'one'`, so a spec
    // declaring BOTH axes resolved to the three-parameter source shape and the
    // outline was silently dropped. A four-parameter apply was then not
    // assignable — too many arguments — and this case rejected.
    //
    // Nothing in the tree was wrong, because no command declared both. That is
    // exactly why the case exists: the defect was unreachable from every
    // declaration and produced no diagnostic anywhere, so no check could have
    // found it and no mutation of an existing proof would have gone red. It was
    // found by building the `reads` axis's first caller and reading what
    // `sources` would hand it.
    //
    // ADR-0040's extension names this combination by name — *"a merge that
    // regenerated the target's TOC would be both"* — as its reason for keeping
    // the axes separate. So the type contradicted the document that introduced
    // it, and this is the case that stops that recurring silently.
    source: `
import type { CommandOfKind, OutlineEntry } from '@monstera/contract';
import type { CommandSpec, MupdfSession } from '@monstera/kernel';
import { captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'one',
  reads: 'outline',
  apply: (
    _session: MupdfSession,
    _command: CommandOfKind<'rotatePages'>,
    _sources: readonly [MupdfSession],
    _outline: readonly OutlineEntry[],
  ) => Promise.resolve(),
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'but a spec declaring sources NONE may not supply a two-session apply',
    expect: 'reject',
    code: 'TS2322',
    // THE HALF THE TYPE SYSTEM DOES HOLD. Without it, every command could
    // quietly acquire a second session parameter and `sources: 'none'` would
    // stop meaning anything — an extra parameter is what a three-argument
    // function has and a two-argument signature does not.
    //
    // Anchored on the SUPPLIED type carrying `source:`, which is what separates
    // this from the writer-mismatch case below: that one's diagnostic is about
    // `ByteImage` against `MupdfSession`, and both would match a bare
    // "property 'apply' is incompatible" pattern. The proof's own cross-product
    // check reported exactly that collision when these were first written.
    // Anchored on the parameter this case adds, for the reads case's reason:
    // both produce the same arity message and only the third parameter differs.
    because: /_source: MupdfSession\) => Promise<void>/u,
    notBecause: null,
    source: `
import type { CommandOfKind } from '@monstera/contract';
import type { CommandSpec, MupdfSession } from '@monstera/kernel';
import { captureRotatePages, invertRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'mupdf',
  sources: 'none',
  reads: 'none',
  apply: (
    _target: MupdfSession,
    _command: CommandOfKind<'rotatePages'>,
    _source: MupdfSession,
  ) => Promise.resolve(),
  capture: captureRotatePages,
  invert: invertRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'A READS-OUTLINE SPEC TAKES THE OUTLINE, on a BYTE-IMAGE writer, and that compiles',
    expect: 'allow',
    // ADR-0040's 2026-09-05 extension, in the direction that must succeed —
    // and deliberately on a byte-image writer, which is where the extension is
    // needed: that shape's apply is `(image, command)` with no session, so a
    // pdf-lib TOC could not reach an outline at all without this.
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
import type { CommandOfKind, OutlineEntry } from '@monstera/contract';
export const spec: CommandSpec<'setPageBackground'> = {
  kind: 'setPageBackground',
  writer: 'pdf-lib',
  sources: 'none',
  reads: 'outline',
  apply: (
    image: ByteImage,
    _command: CommandOfKind<'setPageBackground'>,
    _outline: readonly OutlineEntry[],
  ) => Promise.resolve(new Uint8Array(image)),
  capture: () => Promise.resolve({ captured: false, reason: 'stub' }),
  invert: (image: ByteImage) => Promise.resolve(image),
  invertible: false,
  undo: 'checkpoint',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'but a spec declaring reads NONE may not supply an apply that takes one',
    expect: 'reject',
    code: 'TS2322',
    // The half the type system holds, and the same asymmetry the sources axis
    // has: an apply that IGNORES the outline satisfies a `reads: 'outline'`
    // spec, because a function may ignore arguments. What it cannot do is
    // demand one nobody passes.
    //
    // Anchored on the PARAMETER this case adds, not on the arity message: the
    // sources case above produces the identical *"too few arguments"* line, and
    // the proof's cross-product check reported the collision the moment both
    // existed. What separates them is which third parameter was supplied.
    because: /_outline: readonly OutlineEntry\[\]\) => Promise<Uint8Array/u,
    notBecause: null,
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
import type { CommandOfKind, OutlineEntry } from '@monstera/contract';
export const spec: CommandSpec<'setPageBackground'> = {
  kind: 'setPageBackground',
  writer: 'pdf-lib',
  sources: 'none',
  reads: 'none',
  apply: (
    image: ByteImage,
    _command: CommandOfKind<'setPageBackground'>,
    _outline: readonly OutlineEntry[],
  ) => Promise.resolve(new Uint8Array(image)),
  capture: () => Promise.resolve({ captured: false, reason: 'stub' }),
  invert: (image: ByteImage) => Promise.resolve(image),
  invertible: false,
  undo: 'checkpoint',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'THE SHIPPED generateToc apply really takes an outline, so reads NONE refuses it',
    expect: 'reject',
    code: 'TS2322',
    // THE TWO CASES ABOVE USE STUBS, and that is the gap this closes. They
    // prove the TYPE binds the axis; they say nothing about whether any shipped
    // apply uses it. An `applyGenerateToc` rewritten to walk `/Outlines` for
    // itself — the second opinion ADR-0040's extension exists to prevent —
    // would be two-parameter, would satisfy `reads: 'outline'` by the same
    // bivariance the sources limit records, and would leave both stub cases
    // green.
    //
    // So this names the real function and asserts it CANNOT sit beside
    // `reads: 'none'`.
    //
    // ANCHORED ON THE SPEC TYPE, not on the parameter. Anchoring on `outline:`
    // was tried first and the proof's own cross-product check refused it within
    // the minute: the stub case above spells the parameter `_outline`, which
    // CONTAINS `outline`, so one matcher accepted the other's diagnostic and
    // neither verdict distinguished them. `CommandSpec<"generateToc">` is text
    // only this case's diagnostic carries — and the harness elides the
    // parameter's type to `{…}` anyway, so the parameter was never going to be
    // the discriminating half.
    because: /Type '\{…\}' is not assignable to type 'CommandSpec<"generateToc">'/u,
    notBecause: /_outline/u,
    source: `
import type { CommandSpec } from '@monstera/kernel';
import { applyGenerateToc, captureGenerateToc, invertGenerateToc } from '@monstera/kernel';
export const spec: CommandSpec<'generateToc'> = {
  kind: 'generateToc',
  writer: 'pdf-lib',
  sources: 'none',
  reads: 'none',
  apply: applyGenerateToc,
  capture: captureGenerateToc,
  invert: invertGenerateToc,
  invertible: false,
  undo: 'checkpoint',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'CONTROL: the same shipped apply compiles beside the reads it declares',
    expect: 'allow',
    // The control for the case above, and it is the one that separates *the
    // axis refuses this apply* from *this apply does not typecheck anywhere*.
    // Without it a broken `applyGenerateToc` would satisfy the rejection for
    // the wrong reason and read as coverage.
    source: `
import type { CommandSpec } from '@monstera/kernel';
import { applyGenerateToc, captureGenerateToc, invertGenerateToc } from '@monstera/kernel';
export const spec: CommandSpec<'generateToc'> = {
  kind: 'generateToc',
  writer: 'pdf-lib',
  sources: 'none',
  reads: 'outline',
  apply: applyGenerateToc,
  capture: captureGenerateToc,
  invert: invertGenerateToc,
  invertible: false,
  undo: 'checkpoint',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'A FORWARDING WRITER DELEGATE PASSES THE REQUEST WHOLE, and that compiles',
    expect: 'allow',
    // The control for the rejection below, and it separates *a dropped field is
    // refused* from *no delegate typechecks any more*. `composition.ts`' two
    // delegates are exactly this shape.
    source: `
import type { CommandExecution } from '@monstera/kernel';
declare const inner: CommandExecution<'mupdf'>;
export const outer: CommandExecution<'mupdf'> = {
  apply: (request) => inner.apply(request),
  capture: (session, command) => inner.capture(session, command),
  invert: (session, kind, inverse) => inner.invert(session, kind, inverse),
};
`,
  },
  {
    name: 'THE CLASS ADR-0069 CLOSED: a delegate that drops source and reads does NOT compile',
    expect: 'reject',
    code: 'TS2345',
    // THE WHOLE POINT OF THE REQUEST, and the case that separates it from the
    // signature it replaced. Written positionally — `(session, command) =>
    // inner.apply(session, command)` — this compiled, because a function that
    // ignores trailing parameters is assignable to one that passes them. It is
    // what `composition.ts` did from 2026-08-31 to 2026-09-16, and what left
    // four FEATURES rows reading *done* having never worked in the running
    // application: every `sources: 'one'` command reached the engine host with
    // no source.
    //
    // THE FIXTURE IS BUILT FROM SOMETHING THE ABSENT GUARD WOULD LET THROUGH,
    // which is the rule for a negative probe: the delegate below is a complete,
    // correctly typed `CommandExecution` in every other respect, so the only
    // thing that can reject it is the request's required fields. A fixture that
    // was broken for some other reason would be refused on a tree where this
    // change had been reverted, and the case would read as coverage.
    //
    // Anchored on the two missing property NAMES, which is text no other case
    // in this file produces — the byte-image and axis cases below and above are
    // TS2322 on an `Apply` instantiation.
    because: /missing the following properties[^\n]*sources, reads/u,
    notBecause: null,
    source: `
import type { CommandExecution } from '@monstera/kernel';
declare const inner: CommandExecution<'mupdf'>;
export const outer: CommandExecution<'mupdf'> = {
  apply: ({ session, command }) => inner.apply({ session, command }),
  capture: (session, command) => inner.capture(session, command),
  invert: (session, kind, inverse) => inner.invert(session, kind, inverse),
};
`,
  },
  {
    name: 'LIMIT: naming the fields does not stop a delegate WRITING undefined over a real source',
    expect: 'allow',
    // THE HALF ADR-0069 DOES NOT CLOSE, recorded here rather than left for a
    // reader to assume closed. A delegate may still destructure the request and
    // hand the inner writer `sources: []` — and a literal that names both
    // `session` and a source may swap them, since both are `MupdfSession`.
    //
    // What changed is that either is now an edit somebody had to write down: a
    // dropped field was the ABSENCE of an edit, which is what made it invisible
    // in review for six weeks.
    //
    // **The guard is `apps/desktop/src/compositionHost.test.ts`**, whose case
    // *sends the source document's session to the host, and not the target's
    // (replacePage)* mints a different handle per open and asserts which one
    // arrived — the same shape `pageMerge.test.ts` is for the `sources` axis's
    // own one-way binding.
    source: `
import type { CommandExecution } from '@monstera/kernel';
declare const inner: CommandExecution<'mupdf'>;
export const outer: CommandExecution<'mupdf'> = {
  apply: ({ session, command, reads }) => inner.apply({ session, command, sources: [], reads }),
  capture: (session, command) => inner.capture(session, command),
  invert: (session, kind, inverse) => inner.invert(session, kind, inverse),
};
`,
  },
  {
    name: 'A BYTE-IMAGE WRITER CANNOT NAME A SECOND DOCUMENT, because its apply is never',
    expect: 'reject',
    code: 'TS2322',
    // B5 rather than a comment. A byte-image writer consumes an image and
    // produces one; there is no session to hand it a second of, so `Apply`
    // resolves that combination to `never` and nothing satisfies it. The
    // alternative — permitting the pair and stating in prose that nobody
    // should write it — is the shape this project's own record says gets
    // written anyway.
    //
    // Anchored on `never` rather than on the property name, because the
    // property name is what the two cases above are anchored on and a matcher
    // that accepts a neighbour's diagnostic distinguishes nothing.
    because: /Type '\(image: ByteImage[^']*' is not assignable to type 'never'/u,
    notBecause: null,
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
export const spec: CommandSpec<'setPageBackground'> = {
  kind: 'setPageBackground',
  writer: 'pdf-lib',
  sources: 'one',
  reads: 'none',
  apply: (image: ByteImage) => Promise.resolve(new Uint8Array(image)),
  capture: () => Promise.resolve({ captured: false, reason: 'stub' }),
  invert: (image: ByteImage) => Promise.resolve(image),
  invertible: false,
  undo: 'checkpoint',
  reproducible: true,
  replay: 'reapply-intent',
};
`,
  },
  {
    name: 'a spec may not declare one writer and supply the apply of ANOTHER',
    expect: 'reject',
    code: 'TS2322',
    // §6's binding, and the case that makes it real. `writer` and `apply` are
    // one indivisible choice (`WriterBinding`), not two independent fields —
    // otherwise a spec could declare `pdf-lib` and hand it MuPDF's handler, and
    // the B3 violation would be a review comment instead of a compile error.
    //
    // Anchored on the PROPERTY, not on the session mismatch beneath it. The
    // deeper line — `ByteImage is not assignable to MupdfSession` — is
    // identical for the capture case below, and the cross-product check caught
    // exactly that when both were first written: one matcher accepting the
    // other's diagnostic means neither verdict distinguishes them.
    //
    // TIGHTENED 2026-09-05, by the same check. ADR-0040's byte-image × sources
    // case also produces *"Types of property 'apply' are incompatible"* — its
    // deeper line is `not assignable to type 'never'` — so the property name
    // alone stopped separating this from it. The pattern now carries the
    // session mismatch as well, which the capture case below cannot produce
    // because its incompatible property is `capture`.
    because:
      /Types of property 'apply' are incompatible[\s\S]*Type 'ByteImage' is not assignable to type 'MupdfSession'/u,
    // None, and the reason is worth stating rather than leaving as a bare null.
    // The name you would expect to be confusable is the DECLARED writer,
    // `pdf-lib` — and it does not appear at all, because it is a value whose
    // literal type never enters the assignability chain. `rotatePages` does
    // survive elision, via `CommandSpec<"rotatePages">`, but it is the command
    // this spec is for rather than a name in reach of the wrong matcher; the
    // cross-product check is what guards that, and it runs regardless.
    notBecause: null,
    // `capture` is CORRECT for pdf-lib here on purpose, so `apply` is the only
    // thing wrong and the diagnostic is about the binding rather than about a
    // missing field.
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
import { applyRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'pdf-lib',
  apply: applyRotatePages,
  capture: () => Promise.resolve({ captured: false, reason: 'stub' }),
  invert: (image: ByteImage) => Promise.resolve(image),
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
  sources: 'none',
  reads: 'none',
};
`,
  },
  {
    name: 'CONTROL: the same spec compiles when the apply matches the declared writer',
    expect: 'allow',
    // Without this, the case above is satisfied by a `CommandSpec` that rejects
    // every byte-image writer for some unrelated reason — "declaring pdf-lib is
    // impossible" and "declaring pdf-lib binds a byte-image apply" would look
    // identical, and only one of them is §6.
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'pdf-lib',
  apply: (image: ByteImage) => Promise.resolve(new Uint8Array(image)),
  capture: () => Promise.resolve({ captured: false, reason: 'stub' }),
  invert: (image: ByteImage) => Promise.resolve(image),
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
  sources: 'none',
  reads: 'none',
};
`,
  },
  {
    name: 'THE SEAM EXPRESSES A BYTE-IMAGE WRITER, with no type assertion',
    expect: 'allow',
    // S-2's control, and the entire evidence for "the seam expresses both
    // writer shapes". Exactly one adapter is implemented — the live-session
    // one, which is what the first command needs — so the byte-image side has
    // nothing behind it, and an unimplemented variant nobody constructs is a
    // vacuous check.
    //
    // NO `as`, NO `any`, NO `satisfies` escape. `any` is already banned by B7;
    // an assertion is not, and a fixture that compiles because of a cast proves
    // the cast works rather than that the type expresses the shape. If this
    // ever needs one, the type does not express it — and that is the finding.
    //
    // Three of the four writers of record consume and produce whole byte
    // images, so this failing is Stage 4 discovering a seam redesign.
    source: `
import type { ByteImage, Apply, EngineWriter } from '@monstera/kernel';

// Lifecycle: for a byte-image writer the session IS the image, so open and
// serialise are identity and nothing is retained by the engine.
export const writer: EngineWriter<ByteImage> = {
  open: (image: ByteImage) => Promise.resolve(image),
  serialise: (session: ByteImage) => Promise.resolve(session),
  close: () => Promise.resolve(),
};

// And the shape difference: consumes an image, PRODUCES a new one. A seam
// modelled only on live-session operations cannot type this — the signature
// would demand a void return and mutation in place.
export const rotate: Apply<'pdf-lib', 'rotatePages'> = (image, command) =>
  Promise.resolve(command.pages.length === 0 ? image : new Uint8Array(image));
`,
  },
  {
    name: 'a byte-image writer may not mutate in place and return void',
    expect: 'reject',
    code: 'TS2322',
    // The other half. Without this the case above passes for a seam whose
    // `Apply` ignores the writer entirely — both shapes would be assignable to
    // one signature, and "expresses both" would mean "distinguishes neither".
    //
    // Anchored on the PARAMETER NAME, because Decision 10's `CommandExecution`
    // produces a diagnostic whose second line is identical to this one. The
    // harness caught that itself on the day the second case was written: two
    // matchers that accept each other's reason certify neither.
    because: /\(image: ByteImage, command: [\s\S]*Type 'void' is not assignable to type 'Promise<ByteImage>'/u,
    notBecause: null,
    source: `
import type { Apply, ByteImage } from '@monstera/kernel';
export const rotate: Apply<'pdf-lib', 'rotatePages'> = (_image: ByteImage) => {};
`,
  },
  {
    name: 'AND EXECUTION EXPRESSES IT TOO, with no type assertion (Decision 10)',
    expect: 'allow',
    // The same argument as the case above, one layer on. ADR-0023 Decision 10
    // restates `Apply`'s shape asymmetry on `CommandExecution`, and a restated
    // conditional is a second place it can be got wrong — a `CommandExecution`
    // whose `apply` returned void for every writer would satisfy every use this
    // repository has today, because `mupdf` is the only writer with an adapter
    // and it is the live-session one.
    //
    // So the byte-image side needs its own fixture for the reason the seam's
    // does: an unimplemented variant nobody constructs is a vacuous check. NO
    // `as`, NO `any`, NO `satisfies` escape — if this needs one, the interface
    // does not express the shape and that is the finding.
    source: `
import type { ByteImage, CommandExecution } from '@monstera/kernel';

// A byte-image writer's execution: apply and invert CONSUME an image and
// PRODUCE a new one. Capture is the same shape for both kinds, because
// capture only ever reads. PDFIUM since ADR-0148 hosted the signer as
// ADR-0121 Decision 3 hosted pdf-lib: it is the byte-image writer left.
export const execution: CommandExecution<'pdfium'> = {
  // THE COMMAND IS NOT READ AT ALL, and the history is the interesting part.
  // This read the rotation's own pages while one command kind existed, then
  // narrowed to the DISCRIMINANT when a second kind arrived, and now reads
  // nothing: KindsRoutedTo<'pdf-lib'> became a proper SUBSET of CommandKind on
  // 2026-09-04, so CommandOfKind<K> stays a deferred conditional and even
  // command.kind is unreachable without widening it back to Command.
  //
  // Each step is the correlated-union limit tightening as the type gets more
  // precise, and none of them weakens this case: what it proves is that a
  // byte-image apply CONSUMES an image and PRODUCES one, with no assertion.
  //
  // THE IMAGE ARRIVES AS THE REQUEST'S session FIELD SINCE ADR-0069: the
  // execution takes one named request, and this writer's session HOLDS the
  // bytes, beside the key that opens them since ADR-0171's addendum. AND IT ANSWERS
  // WHAT IT DREW AS BOXES BESIDE THE IMAGE since ADR-0174, and what its checks noted since ADR-0270, none here.
  apply: ({ session }) => Promise.resolve({ image: new Uint8Array(session.bytes), boxed: [], more: 0, noted: [] }),
  capture: (_image, _command) => Promise.resolve({ captured: false, reason: 'none' }),
  invert: (image, _kind, _inverse) => Promise.resolve({ image: new Uint8Array(image.bytes), boxed: [], more: 0, noted: [] }),
};
`,
  },
  {
    name: "a byte-image writer's EXECUTION may not answer the bare image (ADR-0174)",
    expect: 'reject',
    code: 'TS2322',
    // THE HAZARD THE BUS HAD: its widened view casts a byte-image answer by the
    // declaration, so an execution that answered bytes where the seam owes the
    // image AND its boxes would be installed as if the bytes were the answer, with
    // the person never told what was drawn as a box. Refused here, at the
    // execution, where the compiler can see it.
    because: /Type 'Uint8Array<ArrayBuffer>' is missing the following properties from type 'AppliedImage': image, boxed, more/u,
    notBecause: null,
    source: `
import type { CommandExecution } from '@monstera/kernel';

export const execution: Pick<CommandExecution<'pdfium'>, 'apply'> = {
  apply: ({ session }) => Promise.resolve(new Uint8Array(session.bytes)),
};
`,
  },
  {
    name: "a byte-image writer's EXECUTION may not return void either",
    expect: 'reject',
    code: 'TS2322',
    // The other half, and it is not covered by the `Apply` pair above: this is
    // a separate conditional in a separate file, so a version of it that
    // ignored the writer would leave the allow-case passing while
    // distinguishing nothing.
    //
    // THE PARAMETER LIST IS EMPTY ON PURPOSE, since ADR-0069. This fixture used
    // to spell `(_image: ByteImage)`, which was the request's predecessor's
    // first parameter; against a one-request signature that same spelling is
    // rejected for the PARAMETER being wrong, and the case would certify a
    // claim about the return type using a diagnostic about the argument. A
    // function taking nothing is assignable parameter-wise to any signature, so
    // the only thing left to reject is the return type — which is this case's
    // whole subject.
    //
    // Anchored on the request parameter, where the seam's pair anchors on
    // `(image: ByteImage, command:` — the two diagnostics agree line for line
    // otherwise, and the harness refuses to certify either verdict while one
    // matcher accepts the other's reason.
    because: /request: ApplyRequest<"pdfium", K>\)[\s\S]*Type 'void' is not assignable to type 'Promise<AppliedImage>'/u,
    notBecause: null,
    source: `
import type { CommandExecution } from '@monstera/kernel';

export const execution: Pick<CommandExecution<'pdfium'>, 'apply'> = {
  apply: () => {},
};
`,
  },
  {
    name: 'A HOSTED writer’s execution takes the HOSTING session and answers a STAGED image (ADR-0121 Decision 3)',
    expect: 'allow',
    // The third shape's own fixture, for the byte-image pair's reason: an unconstructed variant is a vacuous check.
    // pdf-lib runs in the MuPDF host, so main hands it the MuPDF session and receives a file the host wrote — never
    // the bytes. NO assertion here either.
    source: `
import type { CommandExecution, MupdfSession, StagedImage } from '@monstera/kernel';

declare const staged: (session: MupdfSession) => Promise<StagedImage>;
export const execution: CommandExecution<'pdf-lib'> = {
  apply: ({ session }) => staged(session),
  capture: (_session, _command) => Promise.resolve({ captured: false, reason: 'none' }),
  invert: (session, _kind, _inverse) => staged(session),
};
`,
  },
  {
    name: 'but a HOSTED execution may not answer the image itself — that is main holding it',
    expect: 'reject',
    code: 'TS2322',
    // THE REJECTION THAT SEPARATES: a hosted apply returning bytes is exactly the defect the shape exists to make
    // unrepresentable — the result arriving in main's memory.
    because: /Type 'Promise<Uint8Array<ArrayBuffer>>' is not assignable to type 'Promise<StagedImage>'/u,
    notBecause: null,
    source: `
import type { CommandExecution } from '@monstera/kernel';

export const execution: Pick<CommandExecution<'pdf-lib'>, 'apply'> = {
  apply: () => Promise.resolve(new Uint8Array(0)),
};
`,
  },
  {
    name: 'a live-session apply may not be handed another engine session',
    expect: 'reject',
    code: 'TS2345',
    // §6's B3 binding: a spec's apply is bound to the session type of its
    // DECLARED writer, so naming one engine and reaching for another's handle
    // is a type error at the point of authoring rather than a review comment.
    because: /'PdfiumSession' is not assignable to parameter of type 'MupdfSession'/u,
    notBecause: null,
    source: `
import type { Apply, MupdfSession, PdfiumSession } from '@monstera/kernel';
declare const apply: Apply<'mupdf', 'rotatePages'>;
declare const foreign: PdfiumSession;
declare const command: { kind: 'rotatePages'; pages: number[]; quarterTurns: 1 };
declare const own: MupdfSession;
export const ok = apply(own, command);
export const bad = apply(foreign, command);
`,
  },
  {
    name: 'AN INVERSE CANNOT SEE THE COMMAND, so it cannot be computed from intent',
    expect: 'reject',
    code: 'TS2554',
    // §3's finding as a signature. An inverse that could read the command could
    // reverse the intent — rotate back by the same quarter turns — and that is
    // the one implementation §3 forbids: it cannot delete a key to restore an
    // inheriting page, and it cannot restore a raw 45 unnormalised.
    //
    // The type does not merely omit the command; supplying one is an error, so
    // the wrong shape is unwritable rather than undocumented.
    because: /Expected 2 arguments, but got 3/u,
    notBecause: null,
    source: `
import type { Invert } from '@monstera/kernel';
declare const invert: Invert<'mupdf', 'rotatePages'>;
declare const session: Parameters<typeof invert>[0];
declare const prior: Parameters<typeof invert>[1];
export const undone = invert(session, prior, { kind: 'rotatePages', pages: [0], quarterTurns: 1 });
`,
  },
  {
    name: 'CONTROL: the inverse takes prior state, and that compiles',
    expect: 'allow',
    // Without it the case above is satisfied by an `Invert` that takes no
    // usable arguments at all — "cannot be called with a command" and "cannot
    // be called" are different claims and only one of them is §3.
    source: `
import type { Invert, MupdfSession, PriorPageRotation } from '@monstera/kernel';
export const invert: Invert<'mupdf', 'rotatePages'> = (
  _session: MupdfSession,
  _prior: readonly PriorPageRotation[],
) => Promise.resolve();
`,
  },
  {
    name: 'THE READABLE LOG IS NOT THE WRITABLE ONE',
    expect: 'reject',
    // TS2740 rather than TS2739 since 2026-09-27, for a count and not a reason: TypeScript names up to four missing
    // members as TS2739 and switches to TS2740 ("… and N more") at the fifth, and `imageIsCurrent` is the fifth.
    code: 'TS2740',
    // §4 gives the log one writer, and it is the same component that owns the
    // counter — so it is the same capability, not a second one. An entry
    // recorded without an applied command makes undo reverse a change the
    // document never received.
    //
    // Asserted on the VIEW rather than on the accessor's arity, and the
    // cross-product check is why: `context.commandLog()` and
    // `context.bumpVersion()` both produce *Expected 1 arguments, but got 0*,
    // so two cases would have had one indistinguishable reason between them.
    // This asks a stronger question anyway — whether `log` is genuinely
    // narrower than the guarded accessor, or merely a second name for it.
    // `trimTo` joins the mutating half here, and it belongs there: it discards
    // entries and moves the cursor, which is exactly what the readable view is
    // separated from. So does `imageIsCurrent` (ADR-0115): it moves the base a
    // host-death replay starts from, and a lane entry that could set it without
    // the bus's capability could tell the replay to skip entries the image lacks. And `resealed` (ADR-0171 Decision 8):
    // it changes the length the budget counts for a held file, so recording one is the bus's alone. `bytesOf`, which
    // only reads that length, is on the readable view and so is not in this list.
    because:
      /missing the following properties from type 'CommandLog': #private, imageIsCurrent, resealed, trimTo, and 3 more/u,
    notBecause: null,
    source: `
import type { CommandLog, DocumentContext } from '@monstera/kernel';
export const mutate = (context: DocumentContext): CommandLog => context.log;
`,
  },
  {
    name: 'CONTROL: but it may ASK the log, without any capability at all',
    expect: 'allow',
    // The half that must stay open. "Is there anything to undo" is a fair
    // question for any work running in the lane, and a narrowing that closed it
    // would push callers towards holding the mutable log for a query — which is
    // how a capability gets handed around until it means nothing.
    source: `
import type { DocumentContext } from '@monstera/kernel';
export const askable = (context: DocumentContext) =>
  context.log.canUndo && context.log.entries.length > 0 && context.log.redoDepth === 0;
`,
  },
  {
    name: 'A LANE ENTRY CANNOT BUMP THE VERSION, because it cannot obtain the capability',
    expect: 'reject',
    code: 'TS2554',
    // ADR-0009 §5's writer of record, as a capability rather than an intention.
    // `bumpVersion` sat on the context reachable by any lane entry, with the
    // narrowing recorded in the ADR as something that would happen when the bus
    // landed — and an intention is what a property has just before it acquires
    // a second writer (B3).
    //
    // This is the ordinary lane entry, calling it the way it used to.
    because: /Expected 1 arguments, but got 0/u,
    notBecause: null,
    source: `
import type { DocumentContext } from '@monstera/kernel';
export const work = (context: DocumentContext) => context.bumpVersion();
`,
  },
  {
    name: 'CONTROL: and it compiles for a holder of the capability',
    expect: 'allow',
    // Without this the case above is satisfied by a `bumpVersion` that cannot
    // be called at all — "narrowed to one writer" and "removed" are different
    // claims, and only the first is §5.
    source: `
import type { CommandWriter, DocumentContext } from '@monstera/kernel';
export const work = (context: DocumentContext, writer: CommandWriter) =>
  context.bumpVersion(writer);
`,
  },
  {
    name: 'NOTHING OUTSIDE THE BUS CAN MINT A CHECKPOINT',
    expect: 'reject',
    code: 'TS2322',
    // §4: the checkpoint is taken by the bus, in one code path, NEVER by a
    // handler. That has to be structural — a rule survives exactly as long as
    // everyone remembers it, and this one is remembered at the moment someone
    // is writing a handler that would find a checkpoint convenient.
    //
    // The brand is the mechanism, and the mint is module-private to
    // `commandBus.ts`. This is the door held shut, tested from outside.
    because: /Type 'Uint8Array<ArrayBuffer>' is not assignable to type 'Checkpoint'/u,
    notBecause: null,
    source: `
import type { Checkpoint } from '@monstera/kernel';
export const forged: Checkpoint = new Uint8Array([1, 2, 3]);
`,
  },
  {
    name: 'a log entry may not be invertible AND carry a checkpoint',
    expect: 'reject',
    code: 'TS2353',
    // §4's two shapes as a type: an entry is one or the other, never both. An
    // invertible entry carrying a checkpoint is the memory behaviour §4
    // rejected — a byte snapshot per command — arriving as an accident.
    because: /'checkpoint' does not exist in type/u,
    notBecause: null,
    source: `
import type { Checkpoint, LogEntry } from '@monstera/kernel';
declare const checkpoint: Checkpoint;
export const entry: LogEntry = {
  kind: 'invertible',
  command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
  inverse: [{ page: 0, prior: { present: false } }],
  checkpoint,
};
`,
  },
  {
    name: 'AN INVERTIBLE DELETE IS UNREPRESENTABLE, because its prior state is never',
    expect: 'reject',
    code: 'TS2322',
    // B5 rather than a runtime check, and there is no runtime check anywhere
    // for it. `CommandPrior['deletePages']` is `never` — a deleted page's prior
    // state is its object graph, which is document-scaled and has no
    // serialisable form — so `LogEntryFor<'deletePages'>`'s invertible member
    // cannot be constructed and `CaptureResult<never>` can only report refusal.
    //
    // WITHOUT THIS CASE the property rests on a comment. A later hand widening
    // `never` to something serialisable would put unbudgeted document-scaled
    // bytes in the log, where `retainedBytes` counts checkpoints only and would
    // under-report by exactly that amount — in the direction nobody notices.
    //
    // ANCHORED AT THE START OF THE REASON: the object meets `never` at the top level here, where the handler case
    // above meets it inside a `Result`'s `error`, and an unanchored pattern accepted both (ADR-0169).
    because: /^Type '\{…\}' is not assignable to type 'never'/u,
    notBecause: null,
    // `LogEntryFor<'deletePages'>` and NOT the collapsed `LogEntry`. Against
    // the union TypeScript reports an excess-property mismatch on `inverse`
    // measured against every kind's prior state at once, which is a true
    // diagnostic about the wrong thing — it would still fire if this kind's
    // prior state were an ordinary object. Naming the kind is what puts `never`
    // in the message.
    source: `
import type { LogEntryFor } from '@monstera/kernel';
export const entry: LogEntryFor<'deletePages'> = {
  kind: 'invertible',
  command: { kind: 'deletePages', pages: [1] },
  inverse: { pages: [1] },
};
`,
  },
  {
    name: 'a TERMINAL entry may not be built without a checkpoint',
    expect: 'reject',
    code: 'TS2322',
    // The other half, and the one §4 names: "a non-invertible command without a
    // checkpoint is unrepresentable". Without this case the type above would be
    // satisfied by an entry union that simply made every field optional.
    because: /Property 'checkpoint' is missing in type '\{…\}' but required in type '\{…\}'/u,
    notBecause: null,
    // `read: undefined` IS PART OF THE FIXTURE, not part of what is under test.
    // A terminal entry has carried what the apply was handed since ADR-0051, so
    // omitting it too makes the reason *checkpoint, read* — a true diagnostic
    // about two things, where this case is about one. Isolating the property
    // under test is what keeps the reason regex above meaningful. `result: null`
    // is the fixture for the same reason since ADR-0162: a terminal entry says
    // whether it is redone from a result, and leaving that out too made the
    // reason *checkpoint, result*.
    source: `
import type { LogEntry } from '@monstera/kernel';
export const entry: LogEntry = {
  kind: 'terminal',
  command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
  reason: 'no prior state',
  read: undefined,
  result: null,
};
`,
  },
  {
    name: 'an entry REDONE FROM ITS RESULT may not carry the credential it was signed with',
    expect: 'reject',
    // TS2322 with the excess property nested under it, which is how the checker reports one inside a union member.
    code: 'TS2322',
    // ADR-0162's whole claim: such an entry keeps its command's KIND and nothing else, so a P12 and a passphrase have
    // no field to be recorded in. The control below is the same entry without them.
    because: /Object literal may only specify known properties, and 'bytes' does not exist in type/u,
    notBecause: null,
    source: `
import type { Checkpoint, LogEntry } from '@monstera/kernel';
declare const file: Checkpoint;
export const entry: LogEntry = {
  kind: 'terminal',
  command: { kind: 'signDocument', bytes: new Uint8Array(), passphrase: 'kept' },
  checkpoint: file,
  reason: 'no prior state',
  read: undefined,
  result: file,
};
`,
  },
  {
    name: 'CONTROL: the same entry, keeping only the kind, compiles',
    expect: 'allow',
    source: `
import type { Checkpoint, LogEntry } from '@monstera/kernel';
declare const file: Checkpoint;
export const entry: LogEntry = {
  kind: 'terminal',
  command: { kind: 'signDocument' },
  checkpoint: file,
  reason: 'no prior state',
  read: undefined,
  result: file,
};
`,
  },
  {
    name: 'an entry whose intent is HELD may not carry the passwords it was applied with',
    expect: 'reject',
    // TS2353 and not the signing case's TS2322: both terminal shapes resolve to the kind alone for this command, so
    // the checker reports the excess property directly rather than under a union member it failed to match.
    code: 'TS2353',
    // ADR-0171 Decision 3: a command declaring `reapply-held-intent` keeps its KIND in the entry and nothing else, and
    // the bus holds the command beside it. So the protect's passwords have no field here, and neither has the rest of
    // the command, since a protect with its passwords taken out is still one a redo could re-run with no password.
    because: /Object literal may only specify known properties, and 'encryption' does not exist in type/u,
    notBecause: null,
    source: `
import type { Checkpoint, LogEntry } from '@monstera/kernel';
declare const file: Checkpoint;
export const entry: LogEntry = {
  kind: 'terminal',
  command: { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: 'kept' },
  checkpoint: file,
  reason: 'no prior state',
  read: undefined,
  result: null,
};
`,
  },
  {
    name: 'CONTROL: the same held entry, keeping only the kind, compiles',
    expect: 'allow',
    source: `
import type { Checkpoint, LogEntry } from '@monstera/kernel';
declare const file: Checkpoint;
export const entry: LogEntry = {
  kind: 'terminal',
  command: { kind: 'setDocumentProtection' },
  checkpoint: file,
  reason: 'no prior state',
  read: undefined,
  result: null,
};
`,
  },
  {
    name: 'an INVERTIBLE held entry may not carry its prior, which can be an earlier protect’s passwords',
    expect: 'reject',
    code: 'TS2353',
    // ADR-0171 Decision 8: the prior is the protection before the protect, so a second protect's prior is the first
    // one's terms. The entry keeps the marker `{ held: true }`, which has no field for them.
    because: /Object literal may only specify known properties, and 'standing' does not exist in type/u,
    notBecause: null,
    source: `
import type { LogEntry } from '@monstera/kernel';
export const entry: LogEntry = {
  kind: 'invertible',
  command: { kind: 'setDocumentProtection' },
  inverse: { held: true, standing: 'protected', terms: 'encrypt=aes-256,user-password="kept"' },
  read: undefined,
};
`,
  },
  {
    name: 'CONTROL: the same invertible held entry, keeping the marker, compiles',
    expect: 'allow',
    source: `
import type { LogEntry } from '@monstera/kernel';
export const entry: LogEntry = {
  kind: 'invertible',
  command: { kind: 'setDocumentProtection' },
  inverse: { held: true },
  read: undefined,
};
`,
  },
  {
    name: 'a spec may not declare one writer and CAPTURE through another',
    expect: 'reject',
    code: 'TS2322',
    // The capture half of §6's binding. `apply` already had this case; without
    // its twin, a spec could declare `pdf-lib` and read prior state through a
    // MuPDF session — the same B3 violation through the read path. Anchored on
    // the property for the reason recorded on the `apply` case above.
    because: /Types of property 'capture' are incompatible/u,
    notBecause: null,
    source: `
import type { ByteImage, CommandSpec } from '@monstera/kernel';
import { captureRotatePages } from '@monstera/kernel/engine';
export const spec: CommandSpec<'rotatePages'> = {
  kind: 'rotatePages',
  writer: 'pdf-lib',
  apply: (image: ByteImage) => Promise.resolve(new Uint8Array(image)),
  // Bound to MuPDF, declared pdf-lib. The read path's B3 violation.
  capture: captureRotatePages,
  invertible: true,
  undo: 'inverse',
  reproducible: true,
  replay: 'reapply-intent',
  sources: 'none',
  reads: 'none',
};
`,
  },
  {
    name: 'a command missing a required parameter does not compile',
    expect: 'reject',
    code: 'TS2741',
    because: /^Property 'quarterTurns' is missing/u,
    // THE CONTROL FOR `diagnose`'s ATOMIC BRANCH, which is the half that had
    // none. An atomic diagnostic has no continuation, so its reason IS the
    // summary with the location prefix stripped — the summary folded back in by
    // construction. Every atomic case that existed anchored on `{}` or on a
    // scalar, so no second property name was ever in reach to match
    // spuriously, and the exclusion mechanism was proven for half the code.
    //
    // This one quotes `{ kind: "rotatePages"; pages: number[]; }`, so `pages`
    // is present in the line and is NOT the reason.
    notBecause: /pages/u,
    // ONE MEMBER, not the union, and the reason is the property this case
    // exists for. Written `Command`, the assignment was atomic while
    // `rotatePages` was the only kind; against a two-member union the compiler
    // answers TS2322 with a continuation, and the atomic branch would have
    // lost its only control silently. Naming the member keeps the diagnostic
    // atomic by construction rather than by how many commands exist today.
    source: `
import type { CommandOfKind } from '@monstera/contract';
export const partial: CommandOfKind<'rotatePages'> = { kind: 'rotatePages', pages: [0] };
`,
  },
  {
    name: 'and against the UNION it is refused too, with the continuation the union produces',
    expect: 'reject',
    code: 'TS2322',
    // The shape a caller actually writes, and it is a different diagnostic from
    // the case above rather than the same one: assigning to a union reports the
    // assignment and names the missing property in its continuation. Both
    // matter — the atomic one proves `diagnose` folds a summary back in, this
    // one proves the union still refuses an incomplete member.
    // ANCHORED ON THE ASSIGNMENT LINE, which is the whole difference between
    // this case and the one above: both reasons name `quarterTurns`, and the
    // union's does so in a CONTINUATION under a summary the atomic one has no
    // equivalent of. Matching the missing property alone accepts both, which
    // the harness's own resolution test refuses.
    // ONE ELIDED MEMBER PER COMMAND KIND, so this pattern widens with the union
    // — two while `rotatePages` and `setLayerVisibility` were the whole of it,
    // three since `movePage` (2026-09-03), eight since `deletePages`,
    // `duplicatePage`, `swapPages`, `insertBlankPage` and `cropPages`, nine
    // since `watermarkPages` (all 2026-09-04), 23 since `createFormField`
    // (2026-09-08), 29 since `replaceTextObject` (2026-09-09), 30 since
    // `deskewPages` (2026-09-10), 31 since `ocrPage` and 32 since `enhancePages`
    // (both 2026-09-11), and 38 through 42 since `setDocumentProtection`,
    // `applyRedactions`, `markMatchesForRedaction`, `sanitizeDocument` and
    // `signDocument` (all 2026-09-12), 43 since `straightenScans` (2026-09-13), and 44
    // since `importPageAsLayer` (2026-09-14), 45 since `importAnnotations` (2026-09-17), and
    // 46 since `editAnnotationText` (2026-09-20), and 47 since
    // `replyToAnnotation` (2026-09-21), and 48 since `editTextBlock` (2026-09-23), and 49 since
    // `setAnnotationAuthor` (2026-09-24).
    //
    // AND PAST EIGHT MEMBERS TYPESCRIPT ITSELF STARTS ELIDING, which is a
    // change in the diagnostic rather than in the type. The reason line is now
    //
    //   '{…} | {…} | {…} | {…} | ... 10 more ... | {…}'
    //
    // — four spelt out, eight counted, one more spelt out. So the member count
    // is `4 + 8 + 1`, and the two numbers a later author has to advance are the
    // repetition below and the digit inside `... N more ...`; they move
    // together, and only their SUM is the union's size.
    //
    // STILL A COUNTED REPETITION, for the reason this comment has always given:
    // `(\{…\} \| )+` matches a union of ANY size, including one this type never
    // had. Counting both parts keeps the case failing the day a command is
    // added, which is the whole of its value — it is a reminder with a
    // compiler behind it, not an assertion about elision.
    //
    // THE SPLIT MOVED, THE SUM DID NOT (decision D, 2026-09-30): with page sets
    // in the union TypeScript spells three members and counts 46, where it
    // spelt four and counted 45. 3 + 46 + 1 is still the union's 50.
    //
    // 52 since `placeSignatureMark` and `placeSignaturePicture` (2026-10-02, ADR-0133): three spelt, 48 counted, one.
    // 53 since `replaceTextAt` (2026-10-04, ADR-0156): three spelt, 49 counted, one.
    // 54 since `editTextOperators` (2026-10-06, ADR-0176): three spelt, 50 counted, one.
    // 57 since `editFormFields`, `duplicateFormField` and `setTabOrder` (2026-10-07, ADR-0193): three spelt, 53 counted, one.
    // 58 since `setLinkOutline` (2026-10-08, ADR-0212): three spelt, 54 counted, one.
    // 59 since `editLink` (2026-10-13, the owner's O6(c)): three spelt, 55 counted, one.
    // 60 since `reshapeAnnotation` (2026-10-13, the owner's O8): three spelt, 56 counted, one.
    // 61 since `resetForm` (2026-10-14, the owner's F7): three spelt, 57 counted, one.
    // 62 since `placeDrawnObject` (2026-10-14, ADR-0240): three spelt, 58 counted, one.
    // 63 since `placePageObjects` (2026-10-14, ADR-0242): three spelt, 59 counted, one.
    // 64 since `arrangePageObject` (2026-10-14, ADR-0244): three spelt, 60 counted, one.
    // 65 since `removePageMarks` (2026-10-15, ADR-0246): three spelt, 61 counted, one.
    // 64 since `insertImagePage` was removed (2026-10-17, ADR-0044's correction): three spelt, 60 counted, one.
    // 58 since Edit object's six kinds were withdrawn (2026-10-21, ADR-0153's correction): three spelt, 54 counted, one.
    // 59 since `resetWholeForm` (2026-10-21, the owner's R23): three spelt, 55 counted, one.
    // 60 since `showHideFields` (2026-10-22, ADR-0259): three spelt, 56 counted, one.
    // 61 since `editDrawnObject` (2026-10-23, ADR-0264): three spelt, 57 counted, one.
    // 62 since `setDocumentInformation` (2026-11-01, ADR-0283): three spelt, 58 counted, one.
    // 64 since `watermarkPicture` and `restyleWatermarkPicture` (2026-12-19, ADR-0300): three spelt, 60 counted, one.
    // 65 since `applyRedactionMark` (2026-12-19, the owner's request of that day): three spelt, 61 counted, one.
    because:
      /^Type '\{…\}' is not assignable to type '\{…\}(?: \| \{…\}){2} \| \.\.\. 61 more \.\.\. \| \{…\}'/u,
    // Nothing to exclude: the harness elides every quoted type, so no second
    // property name is in reach of this reason.
    notBecause: null,
    source: `
import type { Command } from '@monstera/contract';
export const partial: Command = { kind: 'rotatePages', pages: [0] };
`,
  },
];

/**
 * Every case's verdict, from ONE TypeScript program holding one file per case (ADR-0245).
 *
 * ## One program, each case its own module
 *
 * A compiler process per case paid TypeScript's start and the contract's declarations sixty-three times — 270 to 337 s
 * on the owner's two-core machine. One program reads the declarations once. Each case stays its own compilation unit
 * because each file is a MODULE: a module's names are its own, so no case can see another's. Under this repository's
 * `NodeNext` and `"type": "module"` the compiler treats every `.ts` file as one, imports or not; the check below reads
 * that same decision (`isExternalModule`) and refuses a file the compiler would put in the shared global scope, so a
 * configuration that changed it fails the run rather than letting cases see each other — measured by forcing
 * `moduleDetection: 'legacy'` with a case of one `const`: refused.
 *
 * ## The same text tsc prints
 *
 * Each file's diagnostics are `getPreEmitDiagnostics(program, file)`, which is what `tsc` reports for that file, and
 * they are formatted by `formatDiagnostics`, the routine `tsc --pretty false` prints through — so `diagnose` and the
 * reason matcher read the text they always read. A diagnostic that belongs to no file (the options, the libraries)
 * would be every case's at once; there must be none, and any is a failure of the whole run, never quietly shared.
 *
 * @param {readonly { source: string }[]} cases
 * @returns {{ ok: boolean, output: string }[]} one per case, in order
 */
function typecheckAll(cases) {
  const files = cases.map((testCase, index) => {
    const path = join(PROBE_DIR, `case-${String(index).padStart(3, '0')}.ts`);
    writeFileSync(path, testCase.source);
    return path;
  });
  const parsed = ts.parseJsonConfigFileContent(
    { extends: PROBE_TSCONFIG.extends, compilerOptions: PROBE_TSCONFIG.compilerOptions, files },
    ts.sys,
    PROBE_DIR,
  );
  if (parsed.errors.length > 0) throw new Error(`The probe tsconfig does not parse:\n${format(parsed.errors)}`);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  const shared = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
  if (shared.length > 0) throw new Error(`The probe program has diagnostics that belong to no case:\n${format(shared)}`);
  return files.map((path) => {
    const file = program.getSourceFile(path);
    if (file === undefined) throw new Error(`The probe program did not read ${path}`);
    if (!ts.isExternalModule(file)) {
      throw new Error(`${path} is not a module, so it would share its names with every other case. Give it an import.`);
    }
    const diagnostics = ts.getPreEmitDiagnostics(program, file);
    return { ok: !diagnostics.some((each) => each.category === ts.DiagnosticCategory.Error), output: format(diagnostics) };
  });
}

/**
 * `tsc --pretty false`'s text for some diagnostics: a path relative to the repository, the position, the code and the
 * message chain, one line per link.
 *
 * @param {readonly import('typescript').Diagnostic[]} diagnostics
 * @returns {string}
 */
function format(diagnostics) {
  return ts.formatDiagnostics(diagnostics, {
    getCanonicalFileName: (name) => name,
    getCurrentDirectory: () => REPO_ROOT,
    getNewLine: () => '\n',
  });
}

/**
 * Splits tsc output into the one diagnostic it should contain, and separates
 * that diagnostic's **summary** from its **reason**.
 *
 * ## Why the summary is not evidence
 *
 * A diagnostic's first line quotes the entire offending type, so it contains
 * **every property name in it**. Measured, for the spec whose `replay` is
 * wrong:
 *
 * ```
 * error TS2322: Type '{ … invertible: true; undo: "inverse"; reproducible: false; replay: "reapply-intent"; }' …
 *   Types of property 'replay' are incompatible.
 * ```
 *
 * A case expecting `reproducible` matches that first line on a naive substring
 * search even though the operative reason is `replay` — both names are present
 * and only one of them is the reason. That is the exact subtle failure this
 * matcher exists to close, reappearing one level up inside the fix. So the
 * reason is the **indented continuation**, never the summary.
 *
 * ## Skipping the first line is NOT the rule, and that was the sharper finding
 *
 * The obvious fix — treat the indented continuation as the reason and drop the
 * summary — is wrong twice over. **Continuations quote types too**, and an
 * atomic diagnostic has no continuation at all, so its reason would be the
 * summary with only a prefix removed: the summary folded straight back in, by
 * construction, on the path that has no other guard. Measured, both on the
 * reason path:
 *
 * ```
 * Property 'quarterTurns' is missing in type '{ kind: "rotatePages"; pages: number[]; }' …
 * Type '{ … invertible: true; undo: "inverse"; }' is missing the following properties … : reproducible, replay
 * ```
 *
 * So the rule is not about *which line*. It is that **a type dump is never
 * evidence, wherever it appears**. Brace contents are elided from the whole
 * diagnostic, leaving its prose: names quoted in prose survive because they are
 * the reason, names visible only because a type was printed do not. With dumps
 * gone the summary is safe to keep, which is why there is no line-based branch
 * here to get wrong.
 *
 * One consequence worth knowing: a case whose only evidence lives *inside* a
 * dump has nothing to anchor on and needs a different case, not a relaxed
 * matcher. `FileHandle`'s brand is the near miss — the summary names the type
 * directly, so it survives elision.
 *
 * @param {string} output
 * @returns {{ heads: string[], reason: string }}
 */
function diagnose(output) {
  const lines = output.split('\n').filter((line) => line.trim() !== '');
  const heads = lines.filter((line) => /^\S.*error TS\d+/u.test(line));
  const message = lines.join('\n').replace(/^.*?error TS\d+:\s*/u, '');

  return { heads, reason: elideTypeDumps(message) };
}

/**
 * A brace-free stand-in used while collapsing dumps. See {@link elideTypeDumps}.
 *
 * NUL, because no compiler diagnostic can contain one.
 *
 * **Constructed numerically, never written as a literal.** A raw NUL in this
 * file makes it binary to git and to grep: diffs stop rendering and searches
 * skip it. That is not hypothetical — this constant was a literal NUL for one
 * commit, and it is what surfaced the guard gap that let it through
 * (`findControlCharacter` had delegated NUL to a check that reads only the
 * first 8000 bytes).
 *
 * `String.fromCharCode(0)` also sidesteps a second trap, met while fixing the
 * first: a backslash-u-0000 escape is one backslash away from the SIX-CHARACTER
 * text of the same name, and the two are indistinguishable at a glance in a
 * diff. Writing the intent as arithmetic removes the question — and no escape
 * for a control character appears anywhere in this file, deliberately.
 */
const DUMP_SENTINEL = String.fromCharCode(0);

/**
 * Collapses every `{ … }` — **at every level** — to a single `{…}`.
 *
 * ## Why this is not a one-line replace to a fixed point
 *
 * Substituting `{…}` directly reintroduces braces, so `[^{}]*` can never span
 * the placeholder and the enclosing level never matches. The loop then reaches
 * a fixed point that looks like completion while having collapsed only the
 * innermost level. Measured:
 *
 * ```
 * in        Type '{ outer: { inner: 1 }; sibling: 2 }' …
 * naive     Type '{ outer: {…}; sibling: 2 }' …        <- outer, sibling survive
 * this      Type '{…}' …
 * ```
 *
 * `outer` and `sibling` surviving is precisely what "a type dump is never
 * evidence" forbids, and **this is live rather than hypothetical**: the client
 * stub's diagnostic nests `ClientApi<{ … Channel<ZodObject<{ … }>> }>`, so
 * `version` and `installChannel` reach the reason text under the naive form.
 * A terminating fixed-point loop is a convincing shape for a job half done.
 *
 * So the collapse targets a **brace-free sentinel**, iterates to the fixed
 * point, and restores once at the end. Flat inputs produce byte-identical
 * output either way, which is why existing patterns keep matching.
 *
 * @param {string} text
 * @returns {string}
 */
function elideTypeDumps(text) {
  if (text.includes(DUMP_SENTINEL)) {
    // A sentinel already present would be restored as a dump that was never
    // there, corrupting the very evidence this function exists to clean.
    throw new Error(
      'Diagnostic text already contains the elision sentinel, so restoring it would ' +
        'invent a type dump. Choose a different sentinel rather than trusting the input.',
    );
  }

  let previous = text;
  for (;;) {
    const next = previous.replace(/\{[^{}]*\}/gu, DUMP_SENTINEL);
    if (next === previous) break;
    previous = next;
  }

  // A dump tsc TRUNCATED has no closing brace, so the balanced pass above
  // cannot see it and leaves the whole thing standing as ordinary text. Found
  // the day a spec type grew past the printer's limit: the diagnostic read
  // `Type '{ kind: "rotatePages"; ... re...' is not assignable` and every
  // property name in it became matchable evidence again — the exact defect the
  // depth fix closed, in a shape it did not cover.
  //
  // The truncation always ends in `...` immediately before the closing quote,
  // which is what makes this matchable without guessing at the content.
  previous = previous.replace(/\{[^{}]*\.\.\.(?=')/gu, DUMP_SENTINEL);

  // A THIRD SHAPE, found 2026-09-04 when the spec table reached six commands:
  // tsc dropped the closing brace with NO trailing `...` at all, leaving
  // `Type '{ rotatePages: ␀; … duplicatePage: ␀' is not assignable`. The
  // balanced pass cannot see it — there is no closing brace — and the pass
  // above requires the ellipsis, so every property name in it was matchable
  // again.
  //
  // The anchor is the same one that made the previous pass safe: an unclosed
  // brace run ending at the closing quote of a quoted type. `[^{}]*` cannot
  // cross into a neighbouring dump, and prose in a tsc diagnostic does not open
  // a brace it never closes.
  //
  // Two truncation shapes in one file is the tell that this list grows with the
  // COMPILER rather than with the code, which is why the refusal below stays a
  // refusal: an eliser that degraded quietly on the fourth shape would hand
  // every matcher printed type text and read exactly like this one working.
  //
  // LAZY, and the greedy spelling was written first and measured wrong: with
  // `*` the run swallowed the closing quote and continued to the LAST quote in
  // the message, eating `but required in type 'CommandSpecs'` — the anchor the
  // case under it depends on. A pass that removes too much reads exactly like
  // one that removes the right amount, because both leave no braces behind.
  //
  // Looped for the balanced pass's reason: an outer unclosed run only becomes
  // brace-free once the inner one has gone.
  for (;;) {
    const next = previous.replace(/\{[^{}]*?(?=')/gu, DUMP_SENTINEL);
    if (next === previous) break;
    previous = next;
  }

  // Anything still carrying a brace is a dump form neither pass understands,
  // and treating it as evidence is the whole defect. REFUSE rather than
  // degrade: an instrument that silently half-works is what S-1 was.
  if (/[{}]/u.test(previous)) {
    throw new Error(
      'A type dump survived elision, so the diagnostic still carries printed type text that ' +
        'a reason matcher could match on. This is a dump shape neither the balanced pass nor ' +
        `the truncation pass recognises — widen them rather than trusting this text:\n${previous}`,
    );
  }

  return previous.replaceAll(DUMP_SENTINEL, '{…}');
}

/**
 * Rebuilds the workspace before probing.
 *
 * The probes resolve `@monstera/*` through each package's exports map, which
 * points at `dist` — so they test the *last successful build*, not the working
 * tree. With `noEmitOnError` set, a source change that fails to compile leaves
 * the previous declarations in place, and the probes then quietly re-verify
 * code that is no longer there. This was found by mutation-testing the proof:
 * a mutation that removed exhaustiveness left it green, because the mutation
 * broke the build and the stale `dist` still had the correct types.
 *
 * Building here means the proof can only ever report on current code.
 */
function buildWorkspace() {
  const result = spawnSync(process.execPath, [TSC_BIN, '--build'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error !== undefined) {
    throw new Error('Could not run tsc to build the workspace', { cause: result.error });
  }
  if (result.status !== 0) {
    throw new Error(
      `The workspace does not compile, so the probes would test stale declarations:\n` +
        `${result.stdout ?? ''}${result.stderr ?? ''}`,
    );
  }
}

/**
 * The reason matcher's own resolution test (audit item 4a), run **before** any
 * case is believed.
 *
 * Two cases differ only in which property mismatches. Swap their expected
 * reasons: both must go red. If either stays green, the matcher cannot
 * distinguish the two values it exists to tell apart, and every verdict it
 * gives afterwards is decoration.
 *
 * This is not hypothetical caution. Whether a property-name anchor works at all
 * is **shape-dependent** — a mismatch reached through an argument position can
 * report `Type '"a"' is not assignable to type '"b"'` with no property name in
 * the message, the property identified only by line and column. A case in that
 * category needs a different anchor, and this test is what says which category
 * a case is in.
 *
 * @param {{ testCase: Case, reason: string }[]} rejected every reject case with
 *   its diagnostic's reason, computed once and shared with the verdict loop —
 *   so this validates the same strings the verdicts are read from, and costs no
 *   extra compiler runs.
 * @returns {string[]} one entry per collision
 */
function resolutionTest(rejected) {
  /** @type {string[]} */
  const problems = [];

  // PART ONE — a type dump must not be evidence.
  //
  // DERIVED from the case list, not listed here. A hardcoded pair covers the
  // cases somebody remembered; every reject case declaring a `notBecause`
  // contributes automatically, so adding one extends this test instead of
  // slipping past it.
  //
  // This part exists because part two alone did not prove what it looked like
  // it proved. The `because` regexes are phrased specifically enough to match
  // only reason prose, so swapping them stays red whether or not type dumps are
  // elided — measured by mutation: folding the dumps back in left part two
  // entirely green. So exclusion is tested the NAIVE way a future author would
  // phrase it, with a bare property name. Removing the elision now turns SIX
  // cases red here, one of them on the atomic path that previously had no
  // control at all.
  for (const { testCase: subject, reason } of rejected) {
    if (subject.notBecause === undefined || subject.notBecause === null) continue;
    if (subject.notBecause.test(reason)) {
      problems.push(
        `"${subject.name}": the reason text matches ${String(subject.notBecause)}, which names ` +
          `something that is NOT the reason. That name is visible only because a TYPE WAS ` +
          `PRINTED — diagnostics quote the whole offending type, in the summary and in the ` +
          `continuations alike, so every property in it appears. Treating a type dump as ` +
          `evidence is what makes this matcher unable to fail.` +
          `\n      reason was:\n${reason}`,
      );
    }
  }

  // PART TWO — no case's expected reason may match ANY OTHER case's reason.
  //
  // The full cross-product, not a hand-written list of confusable pairs. Pairs
  // cover the collisions somebody noticed, and the one that mattered was
  // outside them: `a handler map missing a channel` anchors on
  // `Property ''app.info'' is missing` with no anchor on the type it is missing
  // FROM, and the client-stub diagnostic begins with exactly that text before
  // continuing `…but required in type 'ClientApi…`. One case's matcher accepted
  // another's reason, and being unpaired is why nothing looked.
  //
  // Every reason is already computed, so this costs n² regex tests over strings
  // in hand. A legitimate collision is a finding — two cases not distinguishable
  // by reason need a stronger anchor — not noise to be exempted.
  for (const { testCase: subject, reason } of rejected) {
    for (const other of rejected) {
      if (other.testCase === subject) continue;
      if (other.testCase.because === undefined) continue;
      if (!other.testCase.because.test(reason)) continue;
      problems.push(
        `"${subject.name}" is also matched by the expected reason of ` +
          `"${other.testCase.name}" (${String(other.testCase.because)}). One case's matcher ` +
          `accepts another case's diagnostic, so neither verdict distinguishes them. ` +
          `Usually the weaker pattern is missing the type it names — anchor it on ` +
          `"…but required in type 'X'" or equivalent.\n      reason was:\n${reason}`,
      );
    }
  }
  return problems;
}

function main() {
  buildWorkspace();

  rmSync(PROBE_DIR, { recursive: true, force: true });
  mkdirSync(PROBE_DIR, { recursive: true });

  /** @type {string[]} */
  const failures = [];

  /**
   * Every case compiled once. The resolution test and the verdicts read the
   * same strings, so the matcher is validated against exactly what it will
   * certify — and the whole file costs one program (`typecheckAll`) rather
   * than one per case plus one per resolution check.
   *
   * @type {{ testCase: Case, ok: boolean, output: string, heads: string[], reason: string }[]}
   */
  const results = [];

  try {
    const verdicts = typecheckAll(CASES);
    CASES.forEach((testCase, index) => {
      const verdict = verdicts[index];
      if (verdict === undefined) throw new Error(`No verdict for ${testCase.name}`);
      const { heads, reason } = diagnose(verdict.output);
      results.push({ testCase, ok: verdict.ok, output: verdict.output, heads, reason });
    });

    // Reject cases that actually rejected: the only ones with a reason to
    // validate. A case that wrongly compiled is reported below on its own.
    const rejected = results
      .filter((r) => r.testCase.expect === 'reject' && !r.ok)
      .map((r) => ({ testCase: r.testCase, reason: r.reason }));

    const unresolved = resolutionTest(rejected);
    if (unresolved.length > 0) {
      process.stderr.write(
        `\nThe reason matcher failed its own resolution test:\n\n` +
          unresolved.map((p) => `  - ${p}`).join('\n\n') +
          `\n\nNothing below is reported, because a matcher that cannot tell two ` +
          `known-different reasons apart cannot certify any of them.\n\n`,
      );
      return 1;
    }
    process.stdout.write(
      `  ok  4a     ${String(rejected.length)} reasons are mutually exclusive, and none rests on a type dump\n`,
    );

    for (const { testCase, ok, output, heads, reason } of results) {
      if (testCase.expect === 'allow') {
        if (ok) process.stdout.write(`  ok  allow  ${testCase.name}\n`);
        else failures.push(`${testCase.name}: expected this to compile, tsc rejected it:\n${output}`);
        continue;
      }

      if (ok) {
        failures.push(
          `${testCase.name}: THE CONTRACT IS NOT EXHAUSTIVE — tsc accepted code that should not compile.`,
        );
        continue;
      }

      // Rejected — but a rejection is not evidence until it is the RIGHT
      // rejection. Every way of breaking a probe (a typo, a renamed export, a
      // second error masking an absent first one) also produces a rejection,
      // and until this check existed the case would have passed on any of them.
      if (heads.length !== 1) {
        // Counted as unindented lines carrying an error code, NOT as a line
        // count: a diagnostic spans two or three lines with indented
        // continuations. This is also what forecloses the combined-mismatch
        // weakness — where two axes are wrong at once tsc emits ONE diagnostic
        // naming only the first, so a case declaring the second fails here
        // without anyone having to remember the rule.
        failures.push(
          `${testCase.name}: expected exactly one diagnostic, got ${String(heads.length)}. ` +
            `A case that provokes several is not testing what it names.\n${output}`,
        );
        continue;
      }

      if (testCase.notBecause === undefined) {
        // `null` is a decision — "nothing else quoted here could match" — and
        // an omission is not. Without this they are indistinguishable, and the
        // silent category is the one where the control was never considered.
        failures.push(
          `${testCase.name}: declares no \`notBecause\`. Every reject case must name a ` +
            `property that appears in the diagnostic but is NOT the reason, or declare ` +
            `\`notBecause: null\` to say there is none.`,
        );
        continue;
      }

      if (!heads[0]?.includes(`error ${testCase.code}:`)) {
        failures.push(
          `${testCase.name}: expected ${testCase.code ?? '(no code declared)'}, got:\n${output}`,
        );
        continue;
      }

      if (testCase.because !== undefined && !testCase.because.test(reason)) {
        failures.push(
          `${testCase.name}: rejected for the wrong reason.\n` +
            `      expected reason to match ${String(testCase.because)}\n` +
            `      actual reason:\n${reason}`,
        );
        continue;
      }

      process.stdout.write(`  ok  reject ${testCase.name}\n`);
    }
  } finally {
    rmSync(PROBE_DIR, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    process.stderr.write(
      `\n${failures.length} contract proof failure(s):\n\n${failures.join('\n\n')}\n`,
    );
    return 1;
  }
  process.stdout.write(`\n${CASES.length} contract cases passed.\n`);
  return 0;
}

process.exit(main());
