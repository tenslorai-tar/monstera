import { MAX_WATERMARK_SCALE, annotationColourSchema, annotationFamilySchema, fileHandleSchema } from '@monstera/contract';
import { z } from 'zod';

/**
 * What the watermark dialog answers with.
 *
 * Its own module for `cropPagesResult.ts`'s reason, and it is a property of the
 * lazy seam rather than of this feature: the entry imports its body with
 * `lazy(() => import(…))` and the body needs the answer's type, so a schema
 * declared beside the entry makes the two files circular.
 *
 * ## The bounds are the COMMAND's, restated
 *
 * Every field here carries the same bound `watermarkPagesSchema` does, and that
 * is a copy rather than an import on purpose: `packages/ui` may not import the
 * kernel, and the contract's schema describes a **command** where this
 * describes a **dialog answer**. The two are the same today and need not stay
 * so — a dialog may one day collect something the command derives.
 *
 * What makes the copy safe is that it cannot drift silently in the direction
 * that matters. A bound loosened here produces a value `resolve` accepts and
 * the boundary refuses, which is a thrown `DialogResultRejected` in front of
 * the user rather than a bad command — loud, and at the moment of the mistake.
 */
/**
 * A watermark's settings without its pages: what the dialog collects, and what the engine RECORDS on the stamp
 * (ADR-0246 Decision 1), so Edit fills the window from the same shape. Not strict, so a record a later version wrote
 * with a field this one does not know still fills what it does know.
 */
export const WATERMARK_SETTINGS = z.object({
  text: z.string().min(1).max(200),
  opacity: z.number().min(0).max(1),
  rotationDegrees: z.number().min(-360).max(360),
  family: annotationFamilySchema,
  fontSize: z.number().positive().max(1000),
  /** Left out, the grey every watermark was before ADR-0246. */
  colour: annotationColourSchema.optional(),
});

/** See {@link WATERMARK_SETTINGS}. */
export type WatermarkSettings = z.infer<typeof WATERMARK_SETTINGS>;

/**
 * {@link WATERMARK_SETTINGS} for a watermark that is a picture (ADR-0300): its look, and never which picture, which the
 * document holds and the record does not name.
 */
export const WATERMARK_PICTURE_SETTINGS = z.object({
  opacity: z.number().min(0).max(1),
  rotationDegrees: z.number().min(-360).max(360),
  scale: z.number().positive().max(MAX_WATERMARK_SCALE),
});

/** See {@link WATERMARK_PICTURE_SETTINGS}. */
export type WatermarkPictureSettings = z.infer<typeof WATERMARK_PICTURE_SETTINGS>;

/** What a recorded watermark may be: words are tried first, since only a record of words holds any. */
export const WATERMARK_RECORD = z.union([WATERMARK_SETTINGS, WATERMARK_PICTURE_SETTINGS]);

/** See {@link WATERMARK_RECORD}. */
export type WatermarkRecord = z.infer<typeof WATERMARK_RECORD>;

const pages = z.union([z.literal('all'), z.array(z.number().int().nonnegative()).min(1)]);

export const WATERMARK_PAGES_RESULT = WATERMARK_SETTINGS.extend({ pages }).strict();

/** The watermark's text, appearance and scope, as the dialog produced them. */
export type WatermarkPagesAnswer = z.infer<typeof WATERMARK_PAGES_RESULT>;

/**
 * A picture, its look and its scope. `picked` is the handle main answered for the file chosen in this window; absent, the
 * picture already on the pages is kept, which only Edit can answer.
 */
export const WATERMARK_PICTURE_RESULT = WATERMARK_PICTURE_SETTINGS.extend({ pages, picked: fileHandleSchema.optional() }).strict();

/** See {@link WATERMARK_PICTURE_RESULT}. */
export type WatermarkPictureAnswer = z.infer<typeof WATERMARK_PICTURE_RESULT>;

/**
 * Everything the window holds as it was typed, for the asking that follows *Choose a picture…*: the window answers,
 * main's picker opens, and the window is asked again with this, so nothing a person typed is lost to a file dialog.
 * The numbers are the fields' own text, so one half typed comes back half typed.
 */
export const WATERMARK_DRAFT = z
  .object({
    kind: z.enum(['text', 'picture']),
    text: z.string(),
    family: z.string(),
    colour: annotationColourSchema.optional(),
    words: z.object({ opacity: z.string(), rotationDegrees: z.string(), size: z.string() }).strict(),
    picture: z.object({ opacity: z.string(), rotationDegrees: z.string(), size: z.string() }).strict(),
    everyPage: z.boolean(),
  })
  .strict();

/** See {@link WATERMARK_DRAFT}. */
export type WatermarkDraft = z.infer<typeof WATERMARK_DRAFT>;

/** *Choose a picture…*, with the window as it stood. */
export const WATERMARK_PICK = z.object({ pick: WATERMARK_DRAFT }).strict();

/** Everything the window answers. */
export const WATERMARK_ANSWERS = z.union([WATERMARK_PAGES_RESULT, WATERMARK_PICTURE_RESULT, WATERMARK_PICK]);

/** See {@link WATERMARK_ANSWERS}. */
export type WatermarkAnswers = z.infer<typeof WATERMARK_ANSWERS>;

/** The picture main picked for this window: what the command names it by, and the file's own name to show. */
export const PICKED_WATERMARK = z.object({ handle: fileHandleSchema, name: z.string().min(1) }).strict();

/** See {@link PICKED_WATERMARK}. */
export type PickedWatermark = z.infer<typeof PICKED_WATERMARK>;
