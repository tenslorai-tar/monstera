import type { CertificationLevel, CommandKind, CommandOfKind, NetworkOcrEngine } from '@monstera/contract';

import type {
  CommandAsset,
  CommandSources,
  CommandTargets,
  PreRead,
  ReadPreRead,
  SavePurpose,
  WriterSession,
  WriterShapeOf,
} from './engineSeam.js';

/**
 * What every command **is** — and nothing about how it is performed
 * ([ADR-0026](../../../docs/DECISIONS/0026-a-declaration-is-not-an-implementation.md)).
 *
 * ## Why this is a module of its own
 *
 * `commandSpecs.ts` used to hold both halves, and every consumer that wanted
 * **routing** got **execution**, because they were properties of one object.
 * That is not a stylistic point: `apply` reaches `rotatePages.ts` →
 * `mupdfWriter.ts` → `import * as mupdf`, so a value import of the spec table
 * binds the MuPDF native library. Measured 2026-08-27 in a bare Node process,
 * peak RSS over bare: `commandBus.js` **+40.1 MB**, the kernel barrel
 * **+41.7 MB**, against **+46.0 MB** for the adapter itself.
 *
 * `main` paid that at startup, while invariant 20 says native faults are
 * uncatchable and §9.17 argues `main`'s budget from *"main holds canonical
 * bytes and never parses"*.
 *
 * **And every routing consumer reads `writer` and nothing else.** Read from
 * source rather than assumed: `commandBus.ts` twice, `documentCommands.ts`
 * once, plus one compile-time read of `replay`. None of them calls `apply`,
 * `capture` or `invert` — those have gone through the **registered writer**
 * since [ADR-0023](../../../docs/DECISIONS/0023-how-the-contained-engine-host-is-built.md)
 * Decision 10 moved them there. So the edge outlived the reason for it, and
 * nothing about the code looked wrong afterwards.
 *
 * ## One declaration in two layers, NEVER two tables
 *
 * `commandSpecs.ts` builds each entry by spreading its declaration here and
 * adding the functions. A command is therefore declared in exactly one place,
 * and a kind declared here without an implementation there does not compile.
 * The rule `commandSpecs.ts` already states about itself — *"a second table
 * would be a second declaration; a second view of one table is not"* — is what
 * this follows, rather than something it evades.
 *
 * ## Nothing here may import an implementation
 *
 * That is the whole property, and it is checkable by reading the import block:
 * one type from the contract, one type from the seam. `engineSeam.ts` is
 * types-only, so neither edge reaches a value. **A value import added to this
 * file re-creates the defect in full**, because everything that routes imports
 * this module.
 */

/**
 * Which component is permitted to write this command's effect (rule B3).
 *
 * One writer per concern. Two writers is how a codebase acquires sidecar hacks,
 * and for a document it is how one engine's idea of the page tree overwrites
 * another's.
 *
 * Derived from the seam rather than listed, so the set of writers has one
 * declaration. A writer added to `WriterSession` without an adapter is a
 * compile error at every spec that names it, which is the direction that fails
 * safe.
 */
export type WriterOfRecord = keyof WriterSession;

/**
 * The writer, carrying its own literal type.
 *
 * A distributed mapped type collapsed to its own union, for the same reason
 * `WriterBinding` in `commandSpecs.ts` is one: it keeps `'mupdf'` meaning
 * `'mupdf'` per entry rather than widening to the whole union, which is what
 * lets `WriterOf<K>` resolve to a single writer and a session type downstream.
 *
 * The **binding** of `apply` to that writer's session stays in `commandSpecs.ts`
 * with the functions it binds — it is a statement about an implementation, and
 * this file has none.
 */
export type WriterRouting = {
  readonly [W in WriterOfRecord]: { readonly writer: W; readonly display: DisplayFor<W> };
}[WriterOfRecord];

/**
 * How a command's effect reaches the screen
 * ([ADR-0084](../../../docs/DECISIONS/0084-a-command-the-view-model-cannot-express-refreshes-the-image.md)).
 *
 * - `'view-model'` — `document.viewModel` carries it, so main's image may stay what it was.
 * - `'image'` — PDF.js draws it from the document's bytes, so after the command main's
 *   canonical image must be the session's bytes, or the effect is right on disk and absent
 *   from the window until the document is reopened (measured 2026-09-18).
 * - `'nothing-drawn'` — no surface draws what it changes.
 *
 * **Declared, never inferred.** MuPDF writes a rotate and a merge alike, so the writer says
 * where an effect lives and not how it is drawn; the author of each command says that here.
 */
export type CommandDisplay = 'view-model' | 'image' | 'nothing-drawn';

/**
 * The displays a writer's commands may declare: a byte-image writer's only.
 *
 * Its `apply` returns the new image and the bus installs it, so a byte-image command is drawn
 * from bytes by construction, and any other declaration would be a claim the path cannot keep.
 */
export type DisplayFor<W extends WriterOfRecord> = WriterShapeOf[W] extends 'byte-image' | 'hosted-image'
  ? 'image'
  : CommandDisplay;

/**
 * Does this command name a second document?
 *
 * [ADR-0040](../../../docs/DECISIONS/0040-a-command-names-a-second-document-by-docid.md)
 * Decision 4, and it is a **declaration rather than an inference from the
 * payload**. A command whose params happen to contain a `DocId` is not the same
 * statement as a command that needs a second session, and reading one off the
 * other is the partial reimplementation of a rule something else owns that B3a
 * is about: the payload is the contract's, the session requirement is the
 * seam's.
 *
 * Every command declares it, including the twelve that answer `'none'`. A field
 * defaulted to `'none'` would be a choice nobody makes and nobody reads, and
 * the point of this table is that each axis is answered once per command where
 * a reviewer meets it — the same argument {@link Invertibility} makes about a
 * consequence travelling with its choice.
 */
export interface SourceRouting {
  readonly sources: CommandSources;
}

/**
 * Does this command name state that already exists, and can therefore be stale?
 *
 * [ADR-0041](../../../docs/DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md)
 * Decision 3, and a **declaration rather than an inference from the payload**,
 * for {@link SourceRouting}'s reason one axis along: a command carrying a field
 * called `version` is not the same statement as a command whose meaning depends
 * on the document not having moved, and reading one off the other is the partial
 * reimplementation B3a is about.
 *
 * Every command declares it, including the sixteen that answer `'none'`.
 *
 * **This is the axis that separates the two kinds of command in the table.**
 * Everything else here is self-contained: it carries the whole of its intent, and
 * applying it twice gives the same result or a second annotation, never the
 * wrong one. A command declaring anything but `'none'` is only meaningful
 * against one version, and the bus refuses it against any other.
 */
export interface TargetRouting {
  readonly targets: CommandTargets;
}

/**
 * Does this command need a value read through another engine?
 *
 * ADR-0040's 2026-09-05 extension, and {@link SourceRouting}'s sibling rather
 * than a widening of it: that axis counts **documents**, this one names
 * **pre-read data**, and they combine independently. Declared on every command
 * for the same reason — an axis defaulted to `'none'` is a choice nobody makes
 * and nobody reads.
 *
 * ## IT CARRIES A FUNCTION, WHICH IS THE FIRST ONE IN THIS FILE
 *
 * ADR-0051, and the cost is taken deliberately rather than slipped in. This
 * file's property is that it holds no implementation — ADR-0026 put the
 * declarations here so that nothing could value-import an engine by asking what
 * a command *is* — and `read` keeps that property: it imports nothing, names two
 * members and copies two fields.
 *
 * What it buys is the only spelling in which a command's **kind** and a
 * pre-read's **needs** are correlated by the checker. A pre-read that takes an
 * argument has to get it from the command, and the places that could do the
 * extraction are: here, per kind and type-checked; a `switch` in the composition
 * root, which is the second routing place §6's mapped types exist to prevent; or
 * an access member taking the whole command union and narrowing by kind, which is
 * a runtime refusal for a state this table makes unreachable.
 *
 * **`reads` and `read` are one arm of a union**, so neither can be written
 * without the other and a `reads: 'none'` command cannot carry a resolver — the
 * `read?: never` arm is what says so, rather than a comment asking nobody to.
 */
export type ReadRouting<K extends CommandKind> =
  | { readonly reads: 'none'; readonly read?: never }
  | {
      readonly [R in keyof PreRead]: {
        readonly reads: R;
        readonly read: ReadPreRead<K, R>;
      };
    }[keyof PreRead];

/**
 * Does this command carry bytes the writer's wire cannot express?
 *
 * [ADR-0044](../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md),
 * and {@link SourceRouting}'s argument a third axis along: declared rather than
 * inferred from a payload that happens to hold a `Uint8Array`, because those are
 * different statements: bytes in a payload need no asset where the writer is
 * reached by a function call, and need one only where it is reached over a wire
 * that cannot carry them.
 *
 * Generic where the other three are not, and that is {@link CommandAsset}'s
 * doing: a kind with no `bytes` field has no member of that union but `'none'`,
 * so declaring an asset on a command that has none is a compile error rather
 * than a transport looking for a file at run time.
 *
 * Every command declares it, including the twenty-three that answer `'none'`.
 */
export interface AssetRouting<K extends CommandKind> {
  readonly asset: CommandAsset<K>;
}

/**
 * Can this be undone, and what does undoing it cost?
 *
 * The consequence is part of the declaration because §4 spends it: a log entry
 * is either `{ command, inverse }` or `{ command, checkpoint }`, and a
 * non-invertible command without a checkpoint is unrepresentable. Declaring
 * `invertible: false` without acknowledging that it forces a checkpoint is how
 * checkpoints quietly become optional.
 *
 * `deletePages` is the shape that makes this real: restoring a deleted page
 * needs its objects, which cannot ride in a serialisable inverse, so it falls
 * to `checkpoint` — while §4 reserves checkpoints for redaction, flatten,
 * encryption and OCR precisely because they are the exception.
 */
export type Invertibility =
  | { readonly invertible: true; readonly undo: 'inverse' }
  | { readonly invertible: false; readonly undo: 'checkpoint' };

/**
 * Does repeating this produce the same bytes, and what does replay do?
 *
 * **Independent of invertibility** (§3a), which is the whole reason it is a
 * separate axis. Signing stamps a timestamp and signs over an exact byte range;
 * OCR output moves with the engine version; AI is nondeterministic by design;
 * anything minting random PDF object identifiers cannot reproduce itself.
 *
 * A command that is not reproducible **records its effect rather than its
 * intent**, and replay re-applies the stored effect instead of re-running the
 * operation. That sentence is the type: `reproducible: false` cannot be written
 * without a stored replay, so the consequence travels with the declaration
 * rather than living in a comment somebody has to find.
 *
 * **Which effect is stored is the second half of the choice**
 * ([ADR-0162](../../../docs/DECISIONS/0162-a-command-whose-effect-is-its-result-is-redone-from-that-result.md)).
 * `stored-effect` stores the pre-read value the apply was handed, and redo
 * re-applies the command with it (OCR). `stored-result` stores the image the
 * apply produced, and redo installs it: the effect of a signature is the signed
 * file, and the entry keeps only the command's kind, so the credential it was
 * applied with is never recorded.
 *
 * **Where a reproducible intent is kept is the third half**
 * ([ADR-0171](../../../docs/DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md)'s
 * Decision 3 addendum). `reapply-intent` keeps it in the entry. `reapply-held-intent`
 * keeps the kind alone in the entry and the whole command in the bus, in memory,
 * for a command whose intent IS a password: a protect with its passwords taken
 * out is still a valid protect, one that writes no password, so the entry holds
 * nothing a redo could re-run by mistake.
 */
export type Reproducibility =
  | { readonly reproducible: true; readonly replay: 'reapply-intent' | 'reapply-held-intent' }
  | { readonly reproducible: false; readonly replay: 'stored-effect' | 'stored-result' };

/**
 * What are this command's bytes for?
 *
 * `docs/ARCHITECTURE.md` §4: *"Every command that reaches the save pipeline
 * declares which row it falls under. A command whose purpose is removal cannot
 * be added without classifying it."* That sentence has stood since 2026-08-16
 * with nowhere to write the classification, because until `flattenFormFields`
 * no command's purpose was removal
 * ([ADR-0045](../../../docs/DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md)).
 *
 * Every command declares it, including the twenty-five that answer
 * `'ordinary'` — {@link SourceRouting}'s argument a fifth axis along. An axis
 * defaulted to the safe value is a choice nobody makes and nobody reads, and
 * here the unsafe direction is the quiet one: a removal that forgot to declare
 * itself produces a document that still contains what it removed, and every
 * check on it passes.
 *
 * **It is not derivable from `undo: 'checkpoint'`**, which is the inference
 * somebody will reach for. `deletePages`, `addLink` and `deleteFormFields` all
 * take checkpoints and none of them is a removal in §4's sense: a checkpoint
 * says *the prior state cannot be serialised*, and a purpose says *the prior
 * state must not survive in the output*. Those are different claims and
 * `deleteFormFields` is the pair that proves it — it removes a widget and its
 * bytes are ordinary, because the person deleting a field is editing a form
 * rather than redacting one.
 */
export interface PurposeRouting {
  readonly purpose: SavePurpose;
}

/**
 * WHAT A COMMAND CHANGES, by the words a certifier's level is stated in
 * ([ADR-0291](../../../docs/DECISIONS/0291-a-certified-document-is-locked-to-what-its-certifier-allowed-and-worked-on-as-a-copy.md)
 * Decision 2; ISO 32000-1 §12.8.2.2): `form-fill`, a field's VALUE (filling, resetting, importing values); `signature`,
 * a certificate signature; `comment`, an annotation of any subtype (the format's unit, so a link and a placed picture
 * are here); `document`, anything else, a field's definition and its visibility included.
 *
 * DECLARED, NOT DERIVED: filling a field and redefining one share a writer, a purpose and a walk, so nothing already
 * declared answers it. Required on every kind, so a command added tomorrow is a compile error until it says.
 */
export type CommandChange = 'form-fill' | 'signature' | 'comment' | 'document';

/** See {@link CommandChange}. */
export interface ChangeRouting {
  readonly changes: CommandChange;
}

/**
 * What each certification level lets change (ADR-0291 Decision 2), the one table: `no-changes` nothing, `form-fill`
 * values and signing, `form-fill-and-annotate` those and annotations. `document` is in none of them.
 */
export const ALLOWED_UNDER: Readonly<Record<CertificationLevel, ReadonlySet<CommandChange>>> = {
  'no-changes': new Set(),
  'form-fill': new Set(['form-fill', 'signature']),
  'form-fill-and-annotate': new Set(['form-fill', 'signature', 'comment']),
};

/**
 * The pages a command changes, in the NEW version's numbering
 * ([ADR-0262](../../../docs/DECISIONS/0262-a-command-declares-the-pages-it-changes.md)): `'all'`, always legal — the
 * whole document may change or its pages move; `'none'` — nothing any page draws changes; or a rule from the command
 * to its pages. **Anything but `'all'` must be covered by the per-kind drawing check** (`pageDeclarations.test.ts`), whose
 * rule over this table is what keeps a narrower declaration from being added without a case: one that names too few
 * leaves an old page on screen.
 */
export type PagesChanged<K extends CommandKind> = 'all' | 'none' | ((command: CommandOfKind<K>) => 'all' | readonly number[]);

/** The pages a page set names, each entry a page or a run of them — the rule for a command that names pages as a set. */
function pagesNamed(set: readonly (number | readonly [number, number])[] | 'all'): 'all' | readonly number[] {
  if (set === 'all') return 'all';
  return set.flatMap((entry) => (typeof entry === 'number' ? [entry] : Array.from({ length: entry[1] - entry[0] + 1 }, (_unused, at) => entry[0] + at)));
}

/** See {@link PagesChanged}. */
export interface PageRouting<K extends CommandKind> {
  readonly pages: PagesChanged<K>;
}

/** Everything one command kind declares about itself, minus the doing of it. */
export type CommandDeclaration<K extends CommandKind> = {
  readonly kind: K;
} & PageRouting<K> &
  WriterRouting &
  SourceRouting &
  TargetRouting &
  ReadRouting<K> &
  AssetRouting<K> &
  PurposeRouting &
  ChangeRouting &
  Invertibility &
  Reproducibility;

/**
 * The declaration table, as a **mapped type over the command kind union**.
 *
 * Not a `Record<string, …>` and not an array: both would accept a table missing
 * a kind, which is a command that dispatches nowhere at runtime. Here the
 * compiler is the check, and `scripts/proofs/contract.proof.mjs` proves it by
 * compiling code that must be rejected.
 */
export type CommandDeclarations = { readonly [K in CommandKind]: CommandDeclaration<K> };

/**
 * The declarations, typed **narrowly** — `satisfies` rather than an annotation.
 *
 * An annotation would widen every `writer` to the whole union, and then nothing
 * downstream could tell which session a given command wants: routing would
 * type-check and the bus would need a cast to call through it. `satisfies`
 * keeps `'mupdf'` as `'mupdf'` while still checking the table against
 * `CommandDeclarations`, so a missing kind and an unrouted kind stay compile
 * errors.
 */
const declarations = {
  rotatePages: {
    kind: 'rotatePages',
    // THE ONE EFFECT THE VIEW MODEL CARRIES: `document.viewModel` answers each drawn page's
    // rotation and PDF.js is overruled on it, so a rotate needs no new bytes in main (ADR-0032).
    display: 'view-model',
    // Invariant L6: page-tree work rewrites in place through MuPDF's own
    // PDFObject API. Rebuilding into a new document drops /AcroForm, /Outlines,
    // /Names and /OCProperties — measured, not assumed (ADR-0006).
    // THE PAGES IT CHANGES (ADR-0262): the ones it turns, checked by `pageDeclarations.test.ts`.
    pages: (command) => pagesNamed(command.pages),
    writer: 'mupdf',
    // ADR-0009 §3: the inverse restores prior state verbatim, including
    // ABSENCE. A page that inherited its rotation is restored by DELETING the
    // key, not by writing back the value that was showing — both render
    // identically and only one of them restores the same document.
    invertible: true,
    undo: 'inverse',
    // Rotation is a value written to a key. Re-running it produces the same
    // bytes, so the log stores intent.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  setLayerVisibility: {
    kind: 'setLayerVisibility',
    display: 'image',
    // `/OCProperties` is part of the document's structure, and invariant L6's
    // argument applies to it directly: ADR-0006 measured a rebuild DROPPING
    // /OCProperties, so this is written in place, for the same reason a
    // rotation is. Through MuPDF's OBJECT api and not its layer api — the
    // latter writes session state that a save does not carry (`layers.ts`,
    // measured 2026-09-03).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // ADR-0009 §3: the inverse restores prior state verbatim. A layer's prior
    // visibility is a boolean the document already carried, so the inverse is
    // the command with that boolean — and it must be the state CAPTURED rather
    // than the negation of what was asked for, because a command that set a
    // layer to the value it already had must invert to a no-op rather than to
    // a flip.
    invertible: true,
    undo: 'inverse',
    // Visibility is a value written to a key. Re-running it produces the same
    // bytes, so the log stores intent.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  movePage: {
    kind: 'movePage',
    display: 'image',
    // Invariant L6, and this is the command that measured it. ADR-0006: MuPDF's
    // own `rearrangePages` drops `/AcroForm` EVEN FOR THE IDENTITY PERMUTATION,
    // and the widget annotations survive on their pages — so the fields still
    // render while the field tree is orphaned, and the document silently stops
    // being a valid AcroForm. The `/Kids` rewrite through the PDFObject API is
    // what preserves all four catalog entries.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The inverse of a move is a move, and it is NOT `{ from: to, to: from }`.
    // Moving 0→2 in `0 1 2 3` gives `1 2 0 3`; moving 2→0 from there gives
    // `0 1 2 3` — correct here and only because a single move's inverse happens
    // to be the transposed move when nothing else shifted. `invertMovePage`
    // derives it rather than transposing, because the transposition is right
    // for a reason that does not generalise and a reader would copy it.
    invertible: true,
    undo: 'inverse',
    // A move rewrites `/Kids` to a derived order. Re-running it from the same
    // document produces the same tree, so the log stores intent.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  deletePages: {
    kind: 'deletePages',
    display: 'image',
    // Invariant L6 and `movePage`'s measurement: the same `/Kids` rewrite, with
    // a keep-set instead of a permutation. `rearrangePages` would express a
    // delete natively and is banned for the reason ADR-0006 measured — it drops
    // `/AcroForm` even for the identity permutation.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // THE FIRST COMMAND TO DECLARE THIS, and the type has named it since the
    // day `Invertibility` was written. A deleted page's prior state is its
    // object graph, which has no serialisable form and is document-scaled —
    // `CommandPrior['deletePages']` is `never` so that an invertible delete
    // cannot be constructed at all.
    invertible: false,
    undo: 'checkpoint',
    // Deleting is a rewrite of `/Kids` to a derived order, exactly as a move
    // is. Re-running it against the same document produces the same tree, so
    // the log stores intent — invertibility and reproducibility are orthogonal
    // (§3a) and this is the first command in the build where they differ.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  duplicatePage: {
    kind: 'duplicatePage',
    display: 'image',
    // Invariant L6 again, and the copy is MuPDF's own `graftObject` rather than
    // a dictionary walk written here — measured 2026-09-04: a new indirect
    // object, dictionaries that diverge, and a shared `/Contents`.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The inverse removes the page the copy occupies, and the capture stores
    // that index rather than re-deriving it from *"after the source"*. The
    // placement is a rule the contract states and could change; a re-deriving
    // inverse would then remove the wrong page for every entry already logged.
    invertible: true,
    undo: 'inverse',
    // A graft of the same source into the same document produces the same tree.
    // The copy's object NUMBER is not part of what the document says, and a
    // full-rewrite save renumbers everything anyway (ADR-0008).
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  swapPages: {
    kind: 'swapPages',
    display: 'image',
    // Invariant L6 and `movePage`'s measurement, a third time: the same
    // `/Kids` rewrite with a symmetric permutation.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The only command here whose inverse is the command itself, and the one
    // place a transposition is legitimate: `swapPermutation` is symmetric in
    // its two arguments and shifts nothing between them, so applying it twice
    // is the identity. `movePage`'s note two entries up warns against the same
    // reasoning, because there the property is a coincidence.
    invertible: true,
    undo: 'inverse',
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  insertBlankPage: {
    kind: 'insertBlankPage',
    display: 'image',
    // Invariant L6 and the same `/Kids` rewrite. MuPDF's `addPage` +
    // `insertPage` would build the page AND put it in the tree, which is a
    // second writer for `/Kids` — the thing `pageOrder.ts` routes every
    // operation through one function to avoid (B3).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `duplicatePage`'s shape: the inverse removes the page the command added,
    // and the capture stores the index rather than re-deriving it.
    invertible: true,
    undo: 'inverse',
    // The page's geometry is read off a neighbour that does not move, so
    // re-running against the same document builds the same page.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  cropPages: {
    kind: 'cropPages',
    display: 'image',
    // A page attribute written in place, exactly as a rotation is. Invariant
    // L6's argument for MuPDF applies unchanged: a rebuild to change one key
    // drops the four catalog entries ADR-0006 measured.
    // THE PAGES IT CHANGES (ADR-0262): the ones it crops, checked by `pageDeclarations.test.ts`.
    pages: (command) => pagesNamed(command.pages),
    writer: 'mupdf',
    // ADR-0009 §3 on a second key: the inverse restores the page's own
    // `/CropBox` verbatim INCLUDING absence, because a page that displayed its
    // media box must come back declaring no crop box. Writing the box in
    // renders identically and is a different document.
    invertible: true,
    undo: 'inverse',
    // The inset is arithmetic on the box the page resolves to, so re-running it
    // against the same document writes the same numbers.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  watermarkPages: {
    kind: 'watermarkPages',
    display: 'image',
    // THE MUPDF WRITER, set in the text boxes' faces (ADR-0235, the owner's L3):
    // it was the first command routed to the pdf-lib byte-image writer, in that
    // writer's three standard fonts, beside the one typesetter every other
    // text Monstera draws takes.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE, and the reason is the same one `deletePages` gives from
    // the other direction: the prior state of a page that has been drawn on is
    // its whole content stream and the resources the drawing added, which
    // cannot ride in a serialisable inverse without restoring half of it
    // (ADR-0235 Decision 4). The entry records `terminal` and undo restores the
    // bytes (ADR-0037).
    invertible: false,
    undo: 'checkpoint',
    // Drawing the same words at the same place writes the same content stream,
    // and a catalogue face's subset is named by a tag derived from its own bytes
    // (`fontSubset.ts`' `subsetTag`), so the font program is the same too.
    // Nothing here mints an identifier, reads a clock or asks an engine whose
    // version could move — which is the list §3a names. `pageWatermark.test.ts`
    // applies it twice and compares the bytes.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  headerFooterPages: {
    kind: 'headerFooterPages',
    display: 'image',
    // `watermarkPages`' writer and reason (ADR-0235).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `watermarkPages`' reason unchanged: the prior state of a page that has
    // been drawn on is its whole content stream and what the drawing added.
    invertible: false,
    undo: 'checkpoint',
    // Drawing the same slots at the same size onto the same pages writes the
    // same content stream. The page-number tokens resolve from the document's
    // own page count and each page's index, so nothing here reads a clock or
    // mints an identifier — the two things §3a spends this axis on.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  batesNumberPages: {
    kind: 'batesNumberPages',
    display: 'image',
    // `watermarkPages`' writer and reason (ADR-0235).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // Drawn content, so `watermarkPages`' reason unchanged: the prior state is
    // the page's whole content stream and what the drawing added.
    invertible: false,
    undo: 'checkpoint',
    // The sequence is a function of `start` and each page's POSITION in the
    // resolved scope, so re-running it against the same document writes the
    // same identifiers. Nothing here reads a clock or a counter that outlives
    // the call — which is what would make a numbering command `stored-effect`,
    // and is worth stating because "sequential" sounds like it should be.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  // A PICTURE AS THE WATERMARK (ADR-0300): `watermarkPages`' axes, for its reasons, with `placeImage`'s asset. The same
  // picture on the same document adds the same object and draws the same stream, so it is reproducible.
  watermarkPicture: {
    kind: 'watermarkPicture',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, as the stamps' are.
    pages: 'all',
    writer: 'mupdf',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'bytes',
    purpose: 'ordinary',
    changes: 'document',
  },
  // ITS LOOK ALONE, the picture taken from the watermark it replaces: the line above with no asset.
  restyleWatermarkPicture: {
    kind: 'restyleWatermarkPicture',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, as the stamps' are.
    pages: 'all',
    writer: 'mupdf',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  removePageMarks: {
    kind: 'removePageMarks',
    display: 'image',
    // THE STAMPS' WRITER (ADR-0246): it removes what that writer appended.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // A CHECKPOINT, for the stamps' reason: the prior state is the content arrays of every page a stamp was on.
    invertible: false,
    undo: 'checkpoint',
    // Removing the same kind from the same document leaves the same arrays: nothing is minted or read from a clock.
    reproducible: true,
    replay: 'reapply-intent',
    // Self-contained, as the stamps are: it names a kind, found wherever the stamps carry it.
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  setPageTransition: {
    kind: 'setPageTransition',
    // NOTHING DRAWN: `/Trans` is read by a presentation viewer, and no surface here draws it.
    display: 'nothing-drawn',
    // A PAGE ATTRIBUTE WRITTEN IN PLACE, exactly as `cropPages` writes
    // `/CropBox` and `rotatePages` writes `/Rotate`. Invariant L6's argument
    // for MuPDF applies unchanged, and nothing here is drawn — so this is not
    // content composition and does not route to pdf-lib, however much
    // *transitions* sounds like presentation.
    // THE PAGES IT CHANGES (ADR-0262): none any surface draws, checked by `pageDeclarations.test.ts`.
    pages: 'none',
    writer: 'mupdf',
    // ADR-0009 §3 on a third key, and the same shape both siblings have:
    // **absence is a value**. A page that declared no `/Trans` must come back
    // declaring none, because a page carrying `/S /R` and a page carrying
    // nothing are different documents even though a reader sees the same
    // thing — the first says *replace*, the second says the producer never
    // considered it.
    invertible: true,
    undo: 'inverse',
    // Writing two dictionary entries from the command's own two fields, with
    // nothing read from a clock or minted.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  setPageBackground: {
    kind: 'setPageBackground',
    display: 'image',
    // Content composition — §3's matrix at ARCHITECTURE.md:381 — and unlike
    // `setPageTransition` next door this one really does write a content
    // stream, which is what puts it on the byte-image writer rather than on
    // MuPDF.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    // `watermarkPages`' reason: the prior state of a page whose content stream
    // has been changed is that whole stream.
    invertible: false,
    undo: 'checkpoint',
    // A fill of the page's own box in three given components, with nothing read
    // from a clock and nothing minted.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  resizePages: {
    kind: 'resizePages',
    display: 'image',
    // `docs/ARCHITECTURE.md:382` names resize on the page-tree-ops row. It
    // touches a content stream, which every pdf-lib command here also does —
    // and the row below is *drawing onto pages*, where this draws nothing: the
    // stream it adds changes the coordinate system the existing marks are read
    // in and puts no marks of its own on the page.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // THE ONLY CONTENT-STREAM COMMAND HERE THAT IS INVERTIBLE, and the reason
    // is that it appends to no stream. It adds two and rewrites `/Contents` to
    // `[transform, ...original, restore]`, so the originals are untouched and
    // the prior state is the array's shape — two numbers and a boolean per
    // page, whatever the document weighs. `watermarkPages`' argument for a
    // checkpoint is *drawing appends to the stream, so the prior state is the
    // stream*; the premise is false here, so the conclusion does not follow.
    invertible: true,
    undo: 'inverse',
    // A scale and a translation computed from the page's own box and the
    // command's two numbers, with nothing read from a clock and nothing minted.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Needs nothing read through another engine; its `apply` takes what the
    // command carries and nothing else.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  deskewPages: {
    kind: 'deskewPages',
    display: 'image',
    // The same write `resizePages` makes, for the same reason: it wraps the
    // page's existing content in a transform and puts no marks of its own on
    // the page. `docs/ARCHITECTURE.md:382`'s page-tree-ops row is MuPDF's, and
    // the row below it — content composition — is *drawing onto pages*, which
    // this does not do. It also RASTERISES to decide the angle, and that is
    // MuPDF's by the matrix's print-and-export rasterisation row, so both
    // halves of this command name the same engine.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `resizePages`' argument, unchanged: it appends to no existing stream, so
    // the prior state is the shape of the `/Contents` array rather than the
    // streams themselves — two numbers and a boolean per page, whatever the
    // document weighs. `pageContentWrap.ts` is the one implementation of it.
    invertible: true,
    undo: 'inverse',
    // MEASURED FROM THE PAGE, which is what makes this `reapply-intent` and not
    // `stored-effect`: nothing is read from a clock and nothing is minted, and
    // re-running against the same document rasterises the same ink and finds
    // the same angle. `generateToc`'s shape — the intent is re-executed and
    // reads the document again.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document, so its `apply` takes one session and is
    // unmoved by ADR-0040's axis existing.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // NEEDS NOTHING READ THROUGH ANOTHER ENGINE, which is the axis this command
    // is most likely to be misfiled on. It reads the document — a raster of it
    // — but through the engine that is about to write, inside the same session.
    // `reads` counts a pre-read from a DIFFERENT writer, and there is none.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  enhancePages: {
    kind: 'enhancePages',
    display: 'image',
    // `docs/ARCHITECTURE.md:372`'s page-tree row and the object surgery beside it:
    // this replaces an image XObject's stream and restates its dictionary, in
    // place, in the session. It is NOT content composition — nothing is drawn onto
    // the page, and the page's content stream is untouched.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The prior state is the image streams themselves, which is document-scaled and
    // exactly what an invertible entry may not retain. §4's reserved list again.
    invertible: false,
    undo: 'checkpoint',
    // DERIVED FROM EACH IMAGE'S OWN HISTOGRAM — Otsu's two class means — so the
    // same document levels to the same bytes. Nothing is read from a clock and
    // nothing is minted. It is NOT idempotent, which is a different property: the
    // second run levels an already-levelled image, and `reproducible` asks whether
    // re-running against the SAME document produces the same result.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // Self-contained: a page list is the user's own selection, not an answer read
    // earlier that the document could have moved past.
    targets: 'none',
    // Needs nothing read through another engine: it decodes, levels and re-encodes
    // inside the session it is writing.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  straightenScans: {
    kind: 'straightenScans',
    display: 'image',
    // `enhancePages`' writer, for its reason and one more: it replaces the image
    // stream AND the page's boxes and content, which is page surgery in the session.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The prior state is the image stream, the boxes and the content that drew it —
    // the image is document-scaled, so §4's reserved list again.
    invertible: false,
    undo: 'checkpoint',
    // FOUND FROM THE IMAGE'S OWN PIXELS: Otsu's split, the largest light region, its
    // extreme corners and the homography they determine. Nothing is read from a clock
    // and nothing is minted, so the same document straightens to the same bytes.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  ocrPage: {
    kind: 'ocrPage',
    display: 'image',
    // §3's matrix puts content composition on `@cantoo/pdf-lib`, and a text layer
    // is drawing onto a page. The RECOGNITION is MuPDF's — it rasterises, by the
    // print-and-export row — which is exactly why this command needs a pre-read
    // rather than a second writer: two engines, one of them writing.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    // `generateToc`'s argument: a byte-image writer's prior state is the document
    // before the write, and there is no serialisable description of "this page
    // without the content stream I am about to append" that pdf-lib can restore
    // from. §4 reserves checkpoints for redaction, flatten, encryption and OCR,
    // and this is the fourth of those four arriving.
    invertible: false,
    undo: 'checkpoint',
    // §3a NAMES THIS CASE: *"OCR output moves with the engine version"*. A redo
    // that re-recognised would pay 3.8–4.4 s per page again and, after a model or
    // engine upgrade between the undo and the redo, would write text the undone
    // document never carried. So the effect is recorded and replayed
    // (ADR-0051 Decision 2) — and this declaration is what fired the trigger
    // `CommandBus.redo` had carried since 2026-09-04.
    reproducible: false,
    replay: 'stored-effect',
    // Names no second document: the page it reads and the page it writes are the
    // same page of the same document.
    sources: 'none',
    // Self-contained. A page index is not state read from an earlier answer — it
    // is the page the reader is looking at — so there is nothing to be stale
    // against. The detector's attribution is the SURFACE's reason for offering
    // the command, not a value this payload carries.
    targets: 'none',
    // THE SECOND COMMAND TO DECLARE A PRE-READ, and the one that made the axis
    // take an argument (ADR-0051). The write is pdf-lib's and the recognition is
    // MuPDF's raster read through Tesseract inside the engine host, so a pdf-lib
    // apply could not reach it: a byte-image apply holds no session at all.
    reads: 'ocr',
    // The resolution, beside the axis. It needs a PAGE, which is the whole reason
    // the member takes an argument — and the language travels with it because the
    // model is chosen per recognition rather than per document.
    // THE REGION TRAVELS WITH IT, and `undefined` is the page. The rectangle is a
    // field of the command, so the expression that builds the request carries it
    // through rather than the pre-read learning to look for it — which is the whole
    // shape of this axis: the declaration knows the payload, the access object knows
    // the document, and neither knows the other.
    // THE ENGINE TRAVELS WITH IT, and the arms are built separately rather than by
    // spreading an engine onto one object: a network engine needs the region to be
    // PRESENT, which a spread cannot express.
    read: (access, command) => {
      const region =
        command.region === undefined
          ? undefined
          : ([
              command.region.x0,
              command.region.y0,
              command.region.x1,
              command.region.y1,
            ] as const);

      if (command.engine !== 'tesseract') {
        // THE PAGE ITSELF, BY NAME (ADR-0202): the person chose these pages for an export, and the contract carried
        // `wholePage` only with no region. A third arm of the request rather than a missing region read as the page.
        if (region === undefined && command.wholePage === true) {
          const network: NetworkOcrEngine = command.engine;
          return access.ocr({ engine: network, page: command.page, wholePage: true });
        }
        if (region === undefined) {
          // UNREACHABLE THROUGH THE BOUNDARY, which refuses this pair before a
          // command exists — and stated as a throw rather than as a comment,
          // because the declaration is also reachable from a caller in process.
          throw new Error(
            `the ${command.engine} engine is never offered on a page unless the reader chose to send these pages, so this ` +
              'command must carry a region or wholePage (ADR-0052 §4 and its 2026-09-12 addition; ADR-0202)',
          );
        }
        // EXHAUSTIVE BY A BINDING, NOT A BRANCH. Tesseract is the one local engine
        // since the TrOCR engine was removed (ADR-0085), so every other engine is a
        // network one by the declared set (ADR-0057) and a guard would always be
        // true. The binding keeps what the guard gave: a LOCAL engine added to the
        // contract makes this line a compile error, rather than a request that is
        // sent to a service.
        const network: NetworkOcrEngine = command.engine;
        // NO LANGUAGE. Each service detects it, and passing the reader's OCR
        // setting would be telling a service something it did not ask for and then
        // believing its answer was about that language.
        return access.ocr({ engine: network, page: command.page, region });
      }

      return access.ocr({
        engine: 'tesseract',
        page: command.page,
        languages: command.languages,
        ...(region === undefined ? {} : { region }),
      });
    },
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  generateToc: {
    kind: 'generateToc',
    display: 'image',
    // §3's matrix at ARCHITECTURE.md:381 names "new document generation
    // (markdown/CSV/TOC/image-to-PDF)" on the content-composition row. Routing
    // it to MuPDF instead would put the read and the write in one session and
    // need no `reads` axis at all — rejected in ADR-0040's extension, because
    // moving one command off that row for convenience is how a matrix stops
    // being evidence.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    // This adds pages, and the prior state of a
    // document that gained pages is the document without them — which is
    // `deletePages`' entry read backwards. `CommandPrior` types it `never`.
    invertible: false,
    undo: 'checkpoint',
    // The outline is read from the document at apply time and the layout is a
    // function of it, so re-running against the same document writes the same
    // page. Nothing is read from a clock and nothing is minted — and the
    // re-read is what makes this `reapply-intent` rather than `stored-effect`:
    // a redo after an undo that moved pages must state the numbers the document
    // has THEN, not the ones it had when the command first ran.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document. Everything it composes comes from the one it
    // is writing into.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // THE FIRST COMMAND TO DECLARE THIS, and the axis was built ahead of it
    // (ADR-0040's 2026-09-05 extension). A byte-image `apply` has no session,
    // so a pdf-lib TOC would have to walk `/Outlines` itself — a second opinion
    // about a question `destinations.ts` owns (B3a), agreeing with it on every
    // ordinary outline and differing on the ones that matter: a cycle, a
    // destination resolved through the name tree, an entry with no reachable
    // page.
    reads: 'outline',
    // THE RESOLUTION, beside the axis it belongs to (ADR-0051). It takes no
    // argument because an outline is a property of the document, and this is
    // what says so where the checker can see it — the member's own signature
    // refuses a page.
    read: (access) => access.outline(),
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  mergeDocument: {
    kind: 'mergeDocument',
    display: 'image',
    // `docs/ARCHITECTURE.md:372` puts "Page tree ops:
    // delete/insert/extract/MERGE/split/crop/resize" on MuPDF, so the writer is
    // assigned rather than chosen — and this is the row that ADR-0040 was
    // written for.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `deletePages`' argument from the target's side: the prior state of a
    // document that gained another document's pages is its whole page tree.
    // ADR-0040's *what this does not do* says the same and adds the half that
    // matters — the checkpoint is of the TARGET, and the source is not modified
    // and needs no entry.
    invertible: false,
    undo: 'checkpoint',
    // Grafting the same source into the same target produces the same tree. The
    // copies' object NUMBERS are not part of what the document says, and a
    // full-rewrite save renumbers everything anyway (ADR-0008) — the same
    // argument `duplicatePage` makes one writer along.
    reproducible: true,
    replay: 'reapply-intent',
    // THE FIRST COMMAND TO DECLARE THIS, and the axis was built ahead of it
    // (ADR-0040 Decision 4). Its `apply` takes the source's session as a third
    // argument it cannot be called without — and note what the type does NOT
    // do: an apply that ignored that argument would still compile, which
    // ADR-0040's correction records as the axis's stated limit. What guards it
    // is `pageMerge.test.ts`, named in the proof's own allow case. SEVERAL since
    // ADR-0152: the person's files in their order, one intent and one entry.
    sources: 'several',
    // Self-contained: it names another DOCUMENT, which is a different axis, and
    // nothing in its payload points into an answer this document gave.
    targets: 'none',
    // Needs nothing read through another engine. Both sessions are MuPDF's, and
    // everything this composes is in the two page trees it already holds.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  replacePage: {
    kind: 'replacePage',
    display: 'image',
    // `docs/ARCHITECTURE.md:372`'s page-tree row, and this one touches both
    // halves of it — a delete and an insert.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `deletePages`' argument and `mergeDocument`'s in one command: the prior
    // state is the replaced page's object graph AND the absence of what
    // arrived. Neither has a serialisable form.
    invertible: false,
    undo: 'checkpoint',
    // The same source pages onto the same target pages produce the same tree.
    // Nothing is read from a clock and nothing is minted.
    reproducible: true,
    replay: 'reapply-intent',
    // ADR-0040's axis, second command to declare it.
    sources: 'one',
    // ITS PAGES POINT INTO THIS DOCUMENT'S PAGE TREE, read at a version. This read
    // `'none'` until 2026-09-14 on the ground that it named another document — true of
    // `source` and false of the target index it carried then (`pages` since 2026-10-04),
    // and the target pages are the half a replace can destroy the wrong page through
    // (ADR-0062's correction).
    targets: 'page',
    // Nothing read through another engine.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  importPageAsLayer: {
    kind: 'importPageAsLayer',
    display: 'image',
    // ADR-0064's row: MuPDF, through the object-tree writer `layers.ts` already is,
    // because the command writes `/OCProperties` and that module is its one writer.
    // *Drawing onto pages* is pdf-lib's, and taking this there would give
    // `/OCProperties` a second writer.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `mergeDocument`'s argument: the prior state is the ABSENCE of five structures — a
    // group in `/OCGs` and `/D/Order`, a Form XObject, its `/XObject` entry and a drawing
    // stream — and none has a serialisable form.
    invertible: false,
    undo: 'checkpoint',
    // The same source page onto the same target page produces the same tree: the drawing's
    // name is the first free `MonsteraLayer<n>` on that page, and nothing is read from a
    // clock or minted.
    reproducible: true,
    replay: 'reapply-intent',
    // ADR-0040's axis, third command to declare it.
    sources: 'one',
    // `replacePage`'s reason: `at` is a position in this document's page tree, read at a
    // version, and a page inserted or moved since would put the layer on another page.
    targets: 'page',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  addAnnotation: {
    kind: 'addAnnotation',
    display: 'image',
    // `docs/ARCHITECTURE.md:386` puts "Annotations (all types), appearance
    // streams" on MuPDF. That is a CLASSIFICATION, not a preference: an
    // annotation is an object in `/Annots` carrying its own appearance stream,
    // which is what makes it selectable and erasable later. Drawing the same
    // rectangle into `/Contents` through the byte-image writer would produce a
    // document that renders identically and has no annotation in it — the
    // `setPageTransition` row's argument, on the other side of the matrix.
    // THE PAGES IT CHANGES (ADR-0262): the one it marks, checked by `pageDeclarations.test.ts`.
    pages: (command) => [command.page],
    writer: 'mupdf',
    // `commandLog.ts`' entry says why, and it is the one `never` there that is
    // a *not yet*: the operation that removes an annotation exists, and the
    // handle naming WHICH one does not. An inverse spelt "the last annotation
    // on the page" would depend on the log's ordering rather than on captured
    // state.
    invertible: false,
    undo: 'checkpoint',
    // MEASURED rather than reasoned, because the obvious guess is wrong.
    // Annotation dictionaries commonly carry `/M` and `/CreationDate`, which
    // would put a clock in the effect and force `stored-effect` — the
    // watermark's `/ModDate` hazard one layer down. MuPDF 1.28.0 writes
    // neither: two runs of the same command against the same bytes produced
    // byte-identical documents (2026-09-05), and a case holds that so a version
    // that starts stamping a date is a red build rather than a silent change of
    // meaning.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document. The rectangle is in its own payload.
    sources: 'none',
    // Self-contained: it carries the whole of its intent, so there is no
    // earlier answer it could be stale against and nothing for the bus to
    // compare a version with.
    targets: 'none',
    // Reads nothing through another engine. The page's boxes and rotation come
    // from the session this apply is already holding.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  removeAnnotation: {
    kind: 'removeAnnotation',
    display: 'image',
    // The same classification the row above carries, from the other direction:
    // an annotation is an object in `/Annots`, so removing one is a page-tree
    // write and MuPDF owns it. Nothing a content-stream writer could do would
    // remove an annotation — it would draw over the appearance and leave the
    // object, which is the redaction row's distinction and the reason that row
    // says the marks remove nothing.
    // THE PAGES IT CHANGES (ADR-0262): the one its marks leave, checked by `pageDeclarations.test.ts`.
    pages: (command) => [command.page],
    writer: 'mupdf',
    // TERMINAL, and NOT for `addAnnotation`'s reason. That one says *not yet*
    // because the handle did not exist; this one has the handle and still
    // cannot record an inverse, because the prior state of a removed annotation
    // is its whole object graph — a dictionary that may reference an appearance
    // stream, which references fonts and images. `deletePages`' argument on a
    // smaller noun: unbounded and unserialisable without inventing a format for
    // arbitrary PDF objects, and a log whose `retainedBytes` counts checkpoints
    // only would under-report it.
    invertible: false,
    undo: 'checkpoint',
    // Removing an object writes no date and consults no clock. The same two
    // runs the row above measures, in the other direction.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document.
    sources: 'none',
    // THE FIRST COMMAND TO DECLARE THIS, and the axis was built with it rather
    // than ahead of it — ADR-0041 Decision 3. Its payload points into an answer
    // `document.annotations` gave at a particular version, and the walk is a
    // total order over a fixed set for that version only. The bus refuses it
    // against any other; nothing in the apply below learns that a comparison
    // happened.
    targets: 'annotation',
    // Reads nothing through another engine. The walk it resolves against is the
    // session's own.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  placeAnnotation: {
    kind: 'placeAnnotation',
    display: 'image',
    // The two rows above, from the third direction: moving an annotation
    // rewrites an object in `/Annots` and its appearance stream. A content
    // writer could draw the shape somewhere else and would leave the original
    // object exactly where it was.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT `addAnnotation`'s *not yet* and not `removeAnnotation`'s *never*. The
    // prior state is expressible — the geometry the annotation carried — and
    // what stops it is that a RECTANGLE is not that geometry: for the four
    // subtypes whose box is derived, placing the old box back maps the points
    // through a second affine and the reported box carries a border outset that
    // does not scale with it. The round trip is close and not equal.
    // `capturePlaceAnnotation` names the trigger.
    invertible: false,
    undo: 'checkpoint',
    // The same measurement `addAnnotation` records: MuPDF 1.28.0 writes no `/M`
    // and no `/CreationDate`, so two runs of the same placement against the same
    // bytes agree. A version that starts stamping a date turns the case red
    // rather than moving what `reproducible` means here.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document.
    sources: 'none',
    // Its payload points into an answer `document.annotations` gave at one
    // version, exactly as `removeAnnotation`'s does. The bus refuses a stale
    // one before this apply is reached.
    targets: 'annotation',
    // Reads nothing through another engine.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  reshapeAnnotation: {
    kind: 'reshapeAnnotation',
    display: 'image',
    // `placeAnnotation`'s object: `/L` or `/Vertices` and the appearance, in `/Annots`.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `placeAnnotation`'s reason one step simpler: the prior points are expressible and would restore exactly, and a
    // checkpoint is what every annotation command takes until a per-target prior exists (`captureStyleAnnotation`).
    invertible: false,
    undo: 'checkpoint',
    // Points from the payload, a label from the shared arithmetic, and no clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // A walk handle at a version, `placeAnnotation`'s.
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  placeImage: {
    kind: 'placeImage',
    display: 'image',
    // `addAnnotation`'s classification and its exact argument: a `/Stamp` is an
    // object in `/Annots` carrying its own appearance stream, and that is what
    // makes it selectable, movable and erasable afterwards. Drawing the image
    // into `/Contents` through the byte-image writer produces a page that
    // renders identically and has no annotation in it, which is the whole of
    // what this row asks for.
    //
    // The pdf-lib route was EXECUTED before this was written and it works —
    // ADR-0044 records five readings. It loses on cost, not capability.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `addAnnotation`'s reason, unchanged: the operation that removes an
    // annotation exists, and an inverse spelt "the last stamp on the page"
    // would depend on the log's ordering rather than on captured state.
    invertible: false,
    undo: 'checkpoint',
    // MEASURED, not assumed, for `addAnnotation`'s reason — and this one has a
    // second way to fail that the others do not. The image XObject is written
    // by `addImage`, so a name or an object identifier minted per call would
    // put randomness in the bytes where the annotation rows have none.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document. The image is in its own payload.
    sources: 'none',
    // Self-contained. It names pages by index and nothing that a walk answered,
    // so there is no earlier answer it could be stale against — the same reason
    // `addAnnotation` declares `'none'` where `placeAnnotation` cannot.
    targets: 'none',
    // Reads nothing through another engine.
    reads: 'none',
    // THE ONE COMMAND THAT ANSWERS ANYTHING ELSE (ADR-0044). Its bytes cannot
    // cross the engine host's wire, which is JSON: a `Uint8Array` arrives as an
    // object of numeric keys and this command's own schema refines it away. So
    // the transport writes them into the directory `engine/open` already grants
    // the host READ on, and puts them back before the apply is called.
    asset: 'bytes',
    purpose: 'ordinary',
    changes: 'comment',
  },
  // A PLAIN SIGNATURE (ADR-0133): `placeImage`'s classification on every axis, for its reasons — a `/Stamp` carrying
  // its own appearance, so it moves, resizes and deletes as any mark; undone by checkpoint because the inverse would be
  // "the last stamp on the page"; reproducible because the drawing is a pure function of the mark and the box.
  placeSignatureMark: {
    kind: 'placeSignatureMark',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    // NO ASSET: the mark crosses the JSON wire in the frame. A drawing does so in its placed form, at most
    // `MAX_PLACED_SIGNATURE_POINTS` points, which is under three quarters of the frame at its worst encoding
    // (`hostRoutes.test.ts`); a kept drawing at its own bound measured ten times the frame (finding DDDDDDD-1).
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  // The picture look: the one difference from the line above is the asset, for `placeImage`'s reason.
  placeSignaturePicture: {
    kind: 'placeSignaturePicture',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'bytes',
    purpose: 'ordinary',
    changes: 'comment',
  },
  styleAnnotation: {
    kind: 'styleAnnotation',
    display: 'image',
    // The annotation rows' classification: `/C`, `/CA` and `/BS` are keys on an
    // object in `/Annots`, and the appearance stream MuPDF regenerates is that
    // object's. A content writer could draw the shape again in another colour
    // and would leave the original exactly where it was.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // The prior is three numbers per annotation and is entirely expressible —
    // the first of the four annotation commands where the format is not what
    // stops it. What stops it is that `CommandPrior` carries one value per
    // command and this names several. `captureStyleAnnotation` has the trigger.
    invertible: false,
    undo: 'checkpoint',
    // Three keys and an appearance stream, and no clock — the same measurement
    // `addAnnotation` records for the object it creates.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // Its payload points into an answer `document.annotations` gave at one
    // version, as `removeAnnotation`'s and `placeAnnotation`'s do.
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  editAnnotationText: {
    kind: 'editAnnotationText',
    display: 'image',
    // `/Contents` is a key on an object in `/Annots`, and for a `FreeText` the
    // appearance stream MuPDF regenerates from it is that object's — the
    // annotation rows' classification exactly.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // THE FIRST INVERTIBLE COMMAND ON THIS WALK, and the reason is the payload
    // rather than the format: `CommandPrior` carries one value per command, and
    // what stopped the three neighbours above is that each names a LIST. An
    // edit names one index and one string. `fillFormField` reached the same
    // conclusion first on the widget walk.
    invertible: true,
    undo: 'inverse',
    // One key and an appearance stream, and no clock — the same measurement
    // `addAnnotation` records for the object it creates.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // Its payload points into an answer `document.annotations` gave at one
    // version, as the three commands above do.
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  setAnnotationAuthor: {
    kind: 'setAnnotationAuthor',
    display: 'image',
    // `/T` is a key on an object in `/Annots` — `editAnnotationText`'s
    // classification with a different key (ADR-0103).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `editAnnotationText`'s reason exactly: one index and one string, so the
    // prior is one value `CommandPrior` can carry.
    invertible: true,
    undo: 'inverse',
    // One key and an appearance stream, and no clock: the name is the payload's.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  replyToAnnotation: {
    kind: 'replyToAnnotation',
    display: 'image',
    // The annotation rows' classification: a reply is an object in `/Annots`
    // carrying its own appearance stream, plus two entries — `/IRT` and `/RT` —
    // on that same object. Nothing about it is page content.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `addAnnotation`'s *not yet*, in its own words: this mints an object whose
    // walk index is not in the payload, so an inverse would have to name the
    // annotation it created. The index this command DOES carry belongs to the
    // mark being answered, which the command never changes — so it is no help
    // at all to an undo, and reading it as one would remove the wrong mark.
    invertible: false,
    undo: 'checkpoint',
    // Two names, a rectangle copied from the parent, a string, and an
    // appearance stream — and no clock. `addAnnotation`'s measurement covers the
    // object; the two entries added here are a name and a reference.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // Its payload points into an answer `document.annotations` gave at one
    // version, as its four neighbours do. **The version check is about what the
    // index POINTS AT**, not about what the command does to it: a document that
    // has moved renumbers the walk, and a reply would then answer whichever mark
    // had slid into that position.
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  addLink: {
    kind: 'addLink',
    display: 'image',
    // A `/Link` is an entry in `/Annots` and a page-tree write, so MuPDF owns it
    // for the annotation rows' reason. It is also NOT an annotation in MuPDF's
    // model — `getAnnotations()` does not return one — which is what put its
    // apply in `pageLinks.ts` rather than beside them.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `addAnnotation`'s *not yet*, on a weaker footing: that one waits for a
    // handle that now exists, and this one waits for a handle nothing has
    // proposed. `document.pageLinks` answers with bounds and a target and no
    // identity at all, which is where the annotations read was before ADR-0041.
    invertible: false,
    undo: 'checkpoint',
    // `createLink` writes `/Rect`, `/BS` and `/A` and no date — the same
    // measurement `addAnnotation` records, on the object beside it.
    reproducible: true,
    replay: 'reapply-intent',
    // Names no second document. A page target is an index into THIS one.
    sources: 'none',
    // Self-contained: the rectangle and the target are its whole intent, and a
    // page index is not a position in an answer somebody was given.
    targets: 'none',
    // Reads nothing through another engine.
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  setLinkOutline: {
    kind: 'setLinkOutline',
    display: 'image',
    // `/Border` and `/C` on a link's own dictionary, which only MuPDF's object layer reaches (`addLink`'s reason).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // Not invertible: a link has no identity to restore to (`addLink`'s `captureAddLink`), so undo restores the checkpoint
    // the bus took (ADR-0037).
    invertible: false,
    undo: 'checkpoint',
    // Two keys written from the payload, and no clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // ITS INDEX POINTS INTO AN ANSWER: `document.pageLinks` at one version, `styleAnnotation`'s axis. A document that has
    // moved renumbers the page's links, and the version check is what stops the outline landing on a neighbour.
    targets: 'link',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  editLink: {
    kind: 'editLink',
    display: 'image',
    // `/Rect` and `/A` on a link, through MuPDF's own `Link` (`addLink`'s reason).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // `setLinkOutline`'s reason: a link has no identity to restore to, so undo restores the checkpoint (ADR-0037).
    invertible: false,
    undo: 'checkpoint',
    // A rectangle and a target from the payload, and no clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // `setLinkOutline`'s handle: a place among the page's links at one version.
    targets: 'link',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'comment',
  },
  fillFormField: {
    kind: 'fillFormField',
    display: 'image',
    // `docs/ARCHITECTURE.md`:385 assigns *"Form fields: fill"* to MuPDF by
    // name, so the writer of record was settled before this row existed and
    // none of it is a B4. The classification holds on its own terms: a field's
    // value is `/V` on an object in `/AcroForm` and the appearance MuPDF
    // regenerates is that object's — measured, 7708 marked pixels before a
    // longer text value and 8701 after.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // THE FIRST INVERTIBLE COMMAND ON EITHER WALK, and the reason is the shape
    // of the payload rather than anything about forms: a fill names ONE widget,
    // so its prior is one value, which is what `CommandPrior` has always been
    // able to hold. `styleAnnotation` refused for exactly the missing half —
    // it names several annotations and would need a list.
    invertible: true,
    undo: 'inverse',
    // `setTextValue`, `setChoiceValue` and `toggle()` write a value and the
    // appearance stream that displays it. No clock, no identifier: the same
    // measurement `addAnnotation` records for the object beside it.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE SECOND MEMBER OF THIS AXIS, and the one `engineSeam.ts` anticipated
    // by name. Its payload points into an answer `document.formFields` gave at
    // one version — a different walk from the annotation one, which is why it
    // is a different member rather than the same word.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'form-fill',
  },
  resetForm: {
    kind: 'resetForm',
    display: 'image',
    // MuPDF, for the fill's reason: it writes field values and the appearances that show them (§3's matrix), and the
    // standard's Reset form is MuPDF's own `pdf_reset_form`.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE, for `importFormData`'s reason: the prior is every value the button's action names, across the
    // document, which the checkpoint restores exactly and an inverse would have to carry whole.
    invertible: false,
    undo: 'checkpoint',
    // The document's defaults decide the writes; nothing mints an identifier or stamps a date.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE BUTTON PRESSED, by its place in the widget walk at a version: the fill's handle.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    // It replaces values in place and unlinks nothing.
    purpose: 'ordinary',
    changes: 'form-fill',
  },
  showHideFields: {
    kind: 'showHideFields',
    display: 'image',
    // `resetForm`'s writer: it writes widgets' `/F` in the session the fill and the reset write in.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE, `resetForm`'s reason: the prior is every widget of every field the action names, across the
    // document, which the checkpoint restores exactly.
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE BUTTON PRESSED, by its place in the widget walk at a version: `resetForm`'s handle.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  resetWholeForm: {
    kind: 'resetWholeForm',
    display: 'image',
    // `resetForm`'s writer, and the same reset (`resetFields`): only what chooses the fields differs.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE, `resetForm`'s reason: the prior is every value in the form.
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // NAMES NOTHING, `replaceAllText`'s shape: every field is the target, so there is no answer to be stale against.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'form-fill',
  },
  deleteFormFields: {
    kind: 'deleteFormFields',
    display: 'image',
    // A widget is an object in `/Annots` and an entry in `/AcroForm`'s tree, so
    // removing one is a page-tree and catalog write — `removeAnnotation`'s
    // classification with a second structure attached. Nothing a content-stream
    // writer could do would remove a field; it would paint over the appearance
    // and leave the object fillable.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // TERMINAL, and it is `removeAnnotation`'s reason strictly larger rather
    // than a new one: the prior state is the widget's whole object graph — a
    // dictionary that may reference an appearance stream, which references
    // fonts and images — plus the field dictionary that held it and every
    // ancestor pruned with it. Unbounded, unserialisable here, and a log whose
    // `retainedBytes` counts checkpoints only would under-report it. ADR-0041's
    // handle does not unblock this: naming the field was never the difficulty.
    invertible: false,
    undo: 'checkpoint',
    // Removing objects writes no date and consults no clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // Its payload points into an answer `document.formFields` gave at one
    // version, as `fillFormField`'s does.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    // ORDINARY, beside a command whose purpose is removal, and the pair is what
    // makes the axis worth having. Deleting a field is editing a form; the
    // widget goes and the person is not asserting that its value must not
    // survive in the bytes. §4's removal row is about redaction, sanitize,
    // flatten, encryption and metadata — a different claim from *this object is
    // gone from the page*.
    purpose: 'ordinary',
    changes: 'document',
  },
  flattenFormFields: {
    kind: 'flattenFormFields',
    display: 'image',
    // `docs/ARCHITECTURE.md` §3 names the call: *"Form fields: flatten —
    // MuPDF, `bake(false, true)`"*. Settled before this row existed, so no B4
    // on the routing. The one that WAS owed is ADR-0045's, on the save.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // TERMINAL, and larger than `deleteFormFields`' reason rather than a new
    // one: this loses every widget in the document AND rewrites the content
    // stream of every page one sat on. There is no bounded prior state.
    invertible: false,
    undo: 'checkpoint',
    // Measured 2026-09-07 across a deliberate 1.1s gap, so the byte comparison
    // straddles a clock tick: two bakes of the same input produce identical
    // bytes, and the output's `/ModDate` is the INPUT's. MuPDF stamps nothing.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE WIDGET WALK since it may name the selected fields (ADR-0226 Decision 16): their handles are positions in it.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    // THE FIRST COMMAND ON THIS AXIS THAT IS NOT `'ordinary'`, and the reason
    // the axis exists at all. §4 puts flatten on the removal row by name, and
    // the measurement says what that costs if it is not honoured: the bake
    // unlinks nine widgets and a plain save writes all nine back out, the
    // object count growing 49 to 55.
    purpose: 'removal',
    changes: 'document',
  },
  setDocumentProtection: {
    kind: 'setDocumentProtection',
    // DRAWN, though no page changes (ADR-0171 Decision 8): the window's bytes are main's canonical image, and that image
    // must be the document as protected, so no copy main keeps of it is the readable form. The renderer opens it with
    // the password it holds for the document (Decision 7).
    display: 'image',
    // `docs/ARCHITECTURE.md` §3's matrix names MuPDF for *encryption,
    // permissions* and has since the founding record, so no B4 on the routing.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // INVERTIBLE (ADR-0171 Decision 8): the prior is the protection the session stood with, bounded and small, so the
    // undo takes no checkpoint, and a checkpoint is a whole copy of the document as it was, readable when it was. That
    // prior can carry an earlier protect's passwords, so the bus holds it beside the entry with the command, and the
    // entry keeps a marker (`RecordedInverse`).
    invertible: true,
    undo: 'inverse',
    // REPRODUCIBLE, and the axis is about the APPLY rather than about the
    // bytes a later save happens to produce. This apply writes nothing to the
    // document: it records an option string on the session, and re-running the
    // same intent leaves the session in the identical state.
    //
    // `aes-256` does derive a fresh file key per save, so two SAVES of one
    // protected document differ — that is the format working, it is true of
    // every save of an already-protected document whether or not this command
    // ever ran, and it is not this command's effect. Declaring
    // `reproducible: false` here would force `replay: 'stored-effect'`, whose
    // stored effect is the whole encrypted document.
    //
    // HELD, because its intent IS the passwords (ADR-0171 Decision 3): the log
    // entry keeps the kind alone and the bus keeps the command beside it, in
    // memory, for redo and for a replay past the image.
    reproducible: true,
    replay: 'reapply-held-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // A REMOVAL (CR-DOC-05, the owner's decision of 2026-10-03): what it removes is
    // the READABLE form. Declared ordinary, its save backed up the file as it was —
    // a copy without the password beside the document just protected — so it takes
    // a removal's save: no backup, and the copies Monstera made deleted
    // (ADR-0139). The collection that also comes with the axis costs nothing here,
    // since a change of encryption rewrites every object anyway (`saveTermsOf`).
    purpose: 'removal',
    changes: 'document',
  },
  applyRedactions: {
    kind: 'applyRedactions',
    display: 'image',
    // `docs/ARCHITECTURE.md` §3's matrix names MuPDF for *redaction* and has
    // since the founding record, so no B4 on the routing.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // TERMINAL, and this is the one command in the table where that is the
    // POINT rather than a cost. The prior state is the content that was
    // removed; recording it would put the redacted text back in the command
    // log, which is the document's own secret in main's memory. `deletePages`
    // is terminal because its prior state is too large; this one is terminal
    // because its prior state must not exist.
    //
    // The checkpoint is the pre-command bytes, which the user asked to be able
    // to undo — and which close-and-reopen drops with the log.
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // NAMES NO ANNOTATION. The marks are in the document and the engine walks
    // them; a payload naming a subset would be a second opinion about which
    // annotations are redactions, whose failure mode is a mark surviving a
    // burn-in that reported success.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // THE SECOND COMMAND ON §4's REMOVAL ROW, and the row names redaction
    // first. An incremental save leaves the covered content readable by walking
    // the xref chain (ADR-0008 rule 1), which is the whole failure redaction
    // exists to prevent — so this is the one place where getting the purpose
    // wrong produces a document that looks redacted and is not.
    purpose: 'removal',
    changes: 'document',
  },
  // ONE MARK (the owner's request of 2026-12-19): the line above on every axis but one, and that one is the feature. It
  // names a mark by the walk's handle at a version, so a document that moved is refused rather than another mark burned
  // in; every other mark stays a mark, which is what the person asked for and the window says.
  applyRedactionMark: {
    kind: 'applyRedactionMark',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, as the burn-in of every mark: it takes the document's own metadata too.
    pages: 'all',
    writer: 'mupdf',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'annotation',
    reads: 'none',
    asset: 'none',
    purpose: 'removal',
    changes: 'document',
  },
  markMatchesForRedaction: {
    kind: 'markMatchesForRedaction',
    display: 'image',
    // §3's matrix names MuPDF for annotations and for redaction, and this
    // command creates annotations. No B4 on the routing.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // TERMINAL, and for `addAnnotation`'s reason at a different scale: an
    // inverse would have to name every mark this created, in a walk whose
    // indices the creation itself moved. `addAnnotation` inverts because it
    // adds exactly one and knows where; this adds as many as the document has
    // matches.
    invertible: false,
    undo: 'checkpoint',
    // Two runs of the same query over the same document mark the same quads:
    // MuPDF's search is deterministic and the marks carry no date.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // ORDINARY. It ADDS objects; nothing is removed until the burn-in, which
    // is the command on the removal row. Declaring this one 'removal' would
    // garbage-collect on every save after a search that removed nothing.
    purpose: 'ordinary',
    changes: 'comment',
  },
  sanitizeDocument: {
    kind: 'sanitizeDocument',
    display: 'image',
    // §3's matrix names MuPDF for *optimize* and for the object model this
    // walks. No B4 on the routing.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // TERMINAL, and `flattenFormFields`' reason one step wider: the removals
    // are catalogue subtrees whose size is the document's, and flattening
    // rewrites the content stream of every page an annotation sat on.
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // THE THIRD COMMAND ON §4's REMOVAL ROW, and the row names sanitize by
    // name. Deleting a catalogue key unlinks the object and a plain save writes
    // it back out — so without this the JavaScript is still in the file and a
    // scan for it would find it.
    purpose: 'removal',
    changes: 'document',
  },
  setDocumentInformation: {
    kind: 'setDocumentInformation',
    // DRAWN FROM BYTES, the default ADR-0084 keeps: nothing on a page changes, but main's image is what a range read
    // and a copy are answered from, and a title only the session held would be one main's image did not.
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): none any surface draws.
    pages: 'none',
    // §3's matrix: metadata is MuPDF's (ADR-0283).
    writer: 'mupdf',
    // A CHECKPOINT, Sanitize's route: the prior XMP packet is the document's size, so a log entry carrying it would be
    // unbounded, and one undo restores both copies together.
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  signDocument: {
    kind: 'signDocument',
    display: 'image',
    // §3's matrix names the writer in its own words: `@signpdf/signpdf` +
    // `@signpdf/signer-p12`, over a placeholder THIS BUILD writes. `signpdf`
    // has been a declared byte-image writer in `writerShapes` since Stage 0
    // with nothing behind it; this is the command that puts something there.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'signpdf',
    // TERMINAL. The prior state is the unsigned document, which is the whole
    // file — and the checkpoint holds exactly that.
    invertible: false,
    undo: 'checkpoint',
    // NOT REPRODUCIBLE, and this one is not a clock artefact to argue away: a
    // PKCS#7 signature is over a document carrying `/M`, the signing time, and
    // the PKCS#7 itself carries a signing-time attribute. Two runs of the same
    // intent produce different bytes by design, which is what a signature IS.
    reproducible: false,
    // ITS EFFECT IS THE SIGNED FILE (ADR-0162): it reads nothing, so there is no pre-read to keep, and redo installs
    // the image the apply produced rather than signing again. The entry keeps only the kind, never the P12.
    replay: 'stored-result',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    // THE CERTIFICATE, and the axis is what keeps it off the renderer's wire:
    // `document.sign` carries no bytes, main picks the file and mints this
    // command, and `renderableCommandSchema` has this kind removed.
    asset: 'bytes',
    // ORDINARY. A signature ADDS three objects and removes nothing, and a
    // collecting save would renumber a document whose byte ranges have just
    // been written to describe the file they are in.
    purpose: 'ordinary',
    changes: 'signature',
  },
  createFormField: {
    kind: 'createFormField',
    display: 'image',
    // `docs/ARCHITECTURE.md`:388 names the writer and the reason in one line:
    // "@cantoo/pdf-lib — the one concern MuPDF has no API for". So the three
    // form commands above route to the structural writer of record and this one
    // does not, which is the matrix splitting a concern by OPERATION — its own
    // granularity, not an exception to B3.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    // NOT INVERTIBLE, and the reason is NOT the byte-image family's. A drawn-on
    // page has no bounded prior state; a create's prior state is *this field did
    // not exist*, which would fit in four words. What rules it out is measured:
    // a create on a document with no `/AcroForm` MINTS one, so removing the
    // field afterwards leaves a document that is not the one handed in. An undo
    // that restores almost the prior state is worse than none.
    //
    // `watermarkPages` anticipated exactly this entry in prose — "deliberately
    // NOT a type constraint: §3's matrix assigns form-field creation to pdf-lib,
    // and that is plausibly invertible". Plausible, and not free; the checkpoint
    // the bus already holds costs nothing (ADR-0039).
    invertible: false,
    undo: 'checkpoint',
    // `openForWriting` pins `updateMetadata: false`, which is what makes this
    // true rather than a hope — an unpinned load rewrites `/ModDate` on save and
    // the defect surfaces only as a flake, when two applies straddle a second.
    // `monstera/no-unpinned-pdf-load` is the mechanism; this line is the claim
    // that mechanism supports.
    //
    // Nothing else here mints an identifier or reads a clock: the font is a
    // standard-14 embedded by name, so there is no font program whose bytes
    // could differ between runs.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // SELF-CONTAINED, like `addAnnotation` and unlike the fill and delete above.
    // It carries a page, a rectangle, a name and a kind — there is no earlier
    // answer it could be stale against, which is also why its payload carries no
    // version. The one collision it can have is with an existing field of the
    // same name, and that is a refusal at apply: the document is the only thing
    // that knows, exactly as it is for every type rule on the fill.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  // THE THREE THAT CHANGE A FIELD THAT EXISTS (ADR-0193), `createFormField`'s writer and for its reason: the field's own
  // dictionary is the concern, and MuPDF has setters for a value and for few of the properties named here. The fill stays
  // MuPDF's, so a property that holds a VALUE (a default) is the only place the two meet, and it is `/DV`, not `/V`.
  editFormFields: {
    kind: 'editFormFields',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    // NOT INVERTIBLE, `createFormField`'s checkpoint and for a different reason: a rename moves a field's identity and a
    // list of edits is a set of dictionaries, so a prior state would be the whole of each. The checkpoint the bus already
    // holds costs nothing (ADR-0039) and restores the document exactly.
    invertible: false,
    undo: 'checkpoint',
    // `openForWriting` pins the metadata, and nothing here mints an identifier or reads a clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE WALK'S OWN: its handles are positions in an answer `document.formFields` gave at one version.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  duplicateFormField: {
    kind: 'duplicateFormField',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'field',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  setTabOrder: {
    kind: 'setTabOrder',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdf-lib',
    invertible: false,
    undo: 'checkpoint',
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // THE WIDGET WALK (ADR-0226 Decision 15): the order puts a page's widgets in order, and a given one names them by
    // their places in the walk, so a stale one would order the wrong fields.
    targets: 'field',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  importFormData: {
    kind: 'importFormData',
    display: 'image',
    // MuPDF, and for two reasons rather than one. It WRITES values, which §3's
    // matrix puts on MuPDF; and it READS an FDF, which is PDF syntax and has no
    // API of its own — measured 2026-09-08, `fdf` appears zero times in
    // `mupdf.d.ts`. Both halves happen where the engine is.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE. The prior is every value of every field the file happens
    // to name — a set the command cannot know until it has parsed, spread
    // across the whole document. `flattenFormFields`' reason at a smaller
    // scale: the checkpoint restores it exactly and an inverse would have to
    // carry a second whole form.
    invertible: false,
    undo: 'checkpoint',
    // The values in the file decide the writes, and `setTextValue`,
    // `setChoiceValue` and the bounded toggle are the same three calls the fill
    // row makes — none of which mints an identifier or stamps a date.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // MATCHES BY NAME, so it names nothing a walk answered. `flattenFormFields`'
    // reason, which is also why the payload carries no version.
    targets: 'none',
    reads: 'none',
    // THE SECOND COMMAND ON THIS AXIS, and the one that made the member's name
    // wrong out loud (ADR-0044's 2026-09-08 correction). A picked file's bytes
    // cannot cross a JSON wire, so they travel the granted directory the
    // document itself arrives through.
    asset: 'bytes',
    // IT REMOVES NOTHING. Every write here replaces a value in place; no object
    // is unlinked, so there is nothing for a collecting save to sweep.
    purpose: 'ordinary',
    changes: 'form-fill',
  },
  importAnnotations: {
    kind: 'importAnnotations',
    display: 'image',
    // MuPDF, for `importFormData`'s two reasons: it creates annotations, which §3 puts on MuPDF,
    // and it reads an FDF, which is PDF syntax only MuPDF opens here (ADR-0077).
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'mupdf',
    // NOT INVERTIBLE, for `importFormData`'s reason: what it adds is decided by a file the command
    // has not parsed, and the checkpoint restores the document exactly.
    invertible: false,
    undo: 'checkpoint',
    // REPRODUCIBLE, on `addAnnotation`'s measurement of the same `createAnnotation` call — MuPDF
    // stamps no date — and a date the file carries is the record's own `/M`, not the clock's.
    // `annotationInterchange.test.ts` applies one file twice and compares the bytes.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    targets: 'none',
    reads: 'none',
    // A PICKED FILE'S BYTES, `importFormData`'s asset.
    asset: 'bytes',
    purpose: 'ordinary',
    changes: 'comment',
  },
  replaceTextObject: {
    kind: 'replaceTextObject',
    display: 'image',
    // THE FIRST COMMAND ROUTED TO PDFIUM, which is what makes the second host
    // buildable at all: `KindsRoutedTo<'pdfium'>` was `never` until this line,
    // and a zod union of zero options cannot be built. `BUILD-PROMPT.md`:257
    // assigns in-place text editing to PDFium in both columns and ADR-0006 kept
    // that row; MuPDF's text API is extraction, so this is a classification
    // rather than a preference.
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdfium',
    // INVERTIBLE, and it is the first byte-image command that is — which
    // `commandDeclarations.test.ts` carried a trigger for and
    // [ADR-0039](../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)'s
    // addition of 2026-09-09 priced before this landed.
    //
    // The comparison that decides it is invertible-against-terminal with the
    // writer held fixed, not against a live-session equivalent: `#sessionFor`
    // calls `ByteImageAccess.current()` for every byte-image command whatever
    // its invertibility, so the serialise is common to both and the whole
    // difference is RETENTION. `CommandLog.trimTo`: *an invertible entry
    // retains no document-scaled bytes*, against one whole document image per
    // terminal entry. Text editing is many small commands against one document,
    // and §4 reserves checkpoints for redaction, flatten, encryption and OCR
    // because they are the exception.
    invertible: true,
    undo: 'inverse',
    // The prior is one object's string put back into the object it came from.
    // Nothing here mints an identifier, stamps a date or asks a model — setting
    // the same text twice produces the same content stream.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // PDFIUM'S PAGE-OBJECT WALK, which is a third index space and not a widening
    // of either MuPDF one — `CommandTargets`' own note says why the two engines'
    // numberings must never be assumed comparable.
    targets: 'text-object',
    reads: 'none',
    // The replacement is a bounded string in the payload. Nothing about a text
    // edit carries bytes a JSON wire cannot express.
    asset: 'none',
    // IT REMOVES NOTHING. `FPDFText_SetText` replaces an object's string in
    // place and `FPDFPage_GenerateContent` rewrites the page's content stream;
    // no object is unlinked, so there is nothing for a collecting save to
    // sweep. **The old glyphs do not survive** — the content stream is
    // regenerated whole — which is the question a reader of `SavePurpose`
    // should be asking here and is a fact about the regeneration rather than
    // about the classification.
    purpose: 'ordinary',
    changes: 'document',
  },
  replaceAllText: {
    kind: 'replaceAllText',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdfium',
    // NOT INVERTIBLE, AND THE PRIOR IS WHY — not because PDFium cannot rebuild
    // what it changed. A prior exists here: every object this
    // changed, with the string it held. It is **document-scaled**, and
    // `CommandLog.trimTo`'s rule is that an invertible entry retains no
    // document-scaled bytes — a replace-all over a thousand pages would keep a
    // thousand pages' worth of strings in the log for ever.
    //
    // So undo takes a checkpoint, which is one whole document image. That is
    // the cheaper of the two and it is bounded by the document rather than by
    // how much of it the command touched.
    invertible: false,
    undo: 'checkpoint',
    // The same two strings against the same bytes produce the same edit. Nothing
    // mints an identifier, stamps a date or asks a model.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // NAMES NOTHING, `flattenFormFields`' shape: there is no answer this could
    // be stale against, which is also why its payload carries no version. A
    // replace-all is *change these words wherever they are*, and a document that
    // moved since the box was typed into has not made that a different request.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // IT REMOVES NOTHING. Every write replaces an object's string in place and
    // the page's content stream is regenerated whole; no object is unlinked.
    purpose: 'ordinary',
    changes: 'document',
  },
  replaceTextAt: {
    kind: 'replaceTextAt',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdfium',
    // INVERTIBLE, `replaceTextObject`'s prior exactly: the one object's string as it was, put back into that object.
    // A spelling review is many single replacements against one document, and a checkpoint each would be a whole
    // document image per word.
    invertible: true,
    undo: 'inverse',
    // The same word at the same point on the same bytes picks the same object and writes the same string.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // NAMES NOTHING A WALK NUMBERS: the point and the word are the occurrence's name, so there is no version for it to
    // be stale against (ADR-0156 Decision 4) — `replaceAllText`'s shape, one occurrence wide.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    purpose: 'ordinary',
    changes: 'document',
  },
  promoteFormObjects: {
    kind: 'promoteFormObjects',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdfium',
    // NOT INVERTIBLE: PDFium can take a Form XObject apart
    // (`FPDFFormObj_RemoveObject`) and offers nothing that builds one. Every
    // piece is still on the page; the container has no constructor.
    invertible: false,
    undo: 'checkpoint',
    // THE SAME PAGE PROMOTES THE SAME WAY. The matrices come off the objects
    // and the composition is arithmetic — nothing mints an identifier or asks
    // the clock. A second run finds no form and does nothing, which is the same
    // bytes rather than a different edit.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // NAMES NO INDEX, `replaceAllText`'s shape. It names a page and every form
    // on it, so there is no walk for a version to be stale against — which is
    // also why its payload carries none. That tie is asserted in
    // `commandDeclarations.test.ts` rather than left to two files agreeing.
    targets: 'none',
    reads: 'none',
    asset: 'none',
    // IT UNLINKS THE EMPTIED FORM, and `'removal'` is still wrong: that axis
    // selects MuPDF's collecting save,
    // and this command's writer is PDFium, whose `FPDF_SaveAsCopy` has no
    // equivalent. Declaring it would name a mechanism that cannot run.
    purpose: 'ordinary',
    changes: 'document',
  },
  editTextBlock: {
    kind: 'editTextBlock',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): all, until the per-kind drawing check covers this kind.
    pages: 'all',
    writer: 'pdfium',
    // NOT INVERTIBLE
    // ([ADR-0096](../../../docs/DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md)
    // Decision 6). A block edit can make lines the page did not have and remove
    // lines a person deleted, and PDFium can describe an object and cannot
    // rebuild one. A prior of the old strings would restore the set text and
    // leave the made lines and the removed ones — an undo that restores half an
    // edit. Undo takes a checkpoint.
    invertible: false,
    undo: 'checkpoint',
    // THE SAME TEXT AGAINST THE SAME BYTES LAYS OUT THE SAME WAY: the widths
    // come from PDFium's layout of the objects written, and nothing mints an
    // identifier or reads the clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // IT NAMES OBJECTS BY PDFIUM'S INDEX, which is the walk `replaceTextObject`
    // names — so its version is checked against the read that produced them.
    targets: 'text-object',
    reads: 'none',
    asset: 'none',
    // IT REMOVES the lines a person deleted, and `'removal'` is still wrong:
    // that axis selects MuPDF's collecting save,
    // and `FPDF_SaveAsCopy` has none.
    purpose: 'ordinary',
    changes: 'document',
  },
  // A PAGE WHOSE TEXT INCLUDES A TYPE 3 FONT, written by MuPDF into its own content
  // stream (ADR-0176). `editTextBlock`'s intent with another writer, because PDFium
  // regenerates such a page without its Type 3 text.
  editTextOperators: {
    kind: 'editTextOperators',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): the one whose content it writes, checked by `pageDeclarations.test.ts`. The page
    // gets a stream of its own, and what it adds to a resource dictionary another page may share is a NAME, which no
    // other page's content draws.
    pages: (command) => [command.page],
    writer: 'mupdf',
    // NOT INVERTIBLE, and a checkpoint is the undo BY DECISION (owner, 2026-10-06):
    // the whole-document copy the checkpoint restores loses nothing an inverse
    // would have put back, so Decision 7's content-and-fonts prior is kept as the
    // rejected alternative rather than built. ADR-0176 carries the dated note.
    invertible: false,
    undo: 'checkpoint',
    // THE SAME BLOCKS AGAINST THE SAME CONTENT LAY OUT THE SAME WAY: widths come
    // from the page's own fonts and nothing mints an identifier or reads a clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // PDFIUM'S OBJECT INDICES, as `editTextBlock` names them: the version is
    // checked against the read that produced them.
    targets: 'text-object',
    // THE FIRST MuPDF COMMAND TO DECLARE A PRE-READ (the correction to ADR-0176):
    // which objects each run is, which only the engine that walked them can say.
    reads: 'pageRuns',
    // AND THE FORM, where the blocks are in one (ADR-0269): its placement's page is what PDFium numbered them on.
    read: (access, command) => access.pageRuns({ page: command.page, form: command.form ?? null }),
    asset: 'none',
    // ORDINARY, so an incremental save: a removal's collecting save would rewrite
    // every object, where this changes one page's content and adds nothing else.
    purpose: 'ordinary',
    changes: 'document',
  },
  // A PICTURE, A SHAPE OR A GROUP edited where the page draws it (ADR-0264): MuPDF splices the object's own bytes and
  // copies every other, where PDFium's regeneration wrote every text object again and refused a font (R20).
  editDrawnObject: {
    kind: 'editDrawnObject',
    display: 'image',
    // THE PAGES IT CHANGES (ADR-0262): the one whose content it splices, checked by `pageDeclarations.test.ts`.
    pages: (command) => [command.page],
    writer: 'mupdf',
    // NOT INVERTIBLE, `editTextOperators`' reason: the checkpoint restores the page's content whole (ADR-0264 Decision 6).
    invertible: false,
    undo: 'checkpoint',
    // The same instructions spliced the same way. Nothing mints an identifier or reads a clock.
    reproducible: true,
    replay: 'reapply-intent',
    sources: 'none',
    // PDFIUM'S OBJECT INDEX, carried for the selection and the lane; the writer finds the object by kind and ordinal.
    targets: 'text-object',
    reads: 'none',
    asset: 'none',
    // ORDINARY, `editTextOperators`' reason: one page's content changes. A removal of a picture a person sees is an
    // edit of the page, not a redaction, `deleteFormFields`' reasoning.
    purpose: 'ordinary',
    changes: 'document',
  },
} satisfies CommandDeclarations;

/** The declarations as declared, with each writer's literal type intact. */
export type DeclaredCommands = typeof declarations;

/** The table every routing consumer reads. */
export const declaredCommands: DeclaredCommands = declarations;

/**
 * The pages `command` changes, as its kind declares them (ADR-0262): `'all'`, or a list in the new version's numbering,
 * each once and in order. The ONE reading of the declaration: main's answers to execute, undo and redo all take it, so
 * they cannot answer one command two ways. Bounded for the wire by the contract's `answeredChangedPages`, where the
 * bound is.
 */
export function pagesChangedBy<K extends CommandKind>(command: CommandOfKind<K>): 'all' | readonly number[] {
  const pages = (declarations as CommandDeclarations)[command.kind].pages;
  if (pages === 'all') return 'all';
  if (pages === 'none') return [];
  const named = pages(command);
  return named === 'all' ? 'all' : [...new Set(named)].sort((a, b) => a - b);
}

/**
 * The pages a command RECORDED IN THE LOG changes, for an undo or a redo of it (ADR-0262 Decision 2): its kind's
 * declaration, read through {@link pagesChangedBy}; and `'all'` for a kind the log keeps by its kind alone — its held
 * intent (`'reapply-held-intent'`) or its stored result (`'stored-result'`) — whose recorded command names no page.
 */
export function pagesChangedByRecorded(command: { readonly kind: CommandKind }): 'all' | readonly number[] {
  const declared = (declarations as CommandDeclarations)[command.kind];
  if (declared.replay === 'reapply-held-intent' || declared.replay === 'stored-result') return 'all';
  return pagesChangedBy(command as CommandOfKind<CommandKind>);
}

/** Which writer of record a given command kind is routed to. */
export type WriterOf<K extends CommandKind> = DeclaredCommands[K]['writer'];
