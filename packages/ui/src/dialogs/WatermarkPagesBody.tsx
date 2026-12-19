import { useLingui } from '@lingui/react';
import { MAX_WATERMARK_SCALE } from '@monstera/contract';
import type { MessageKey } from '@monstera/shared';
import type { ReactElement, RefObject } from 'react';
import { useRef, useState } from 'react';

import type { ReadFontList } from '../FontPicker.js';
import {
  STAMP_EDIT_APPLY,
  STAMP_EDIT_PAGES,
  WATERMARK_PAGES_APPLY,
  WATERMARK_PAGES_NOT_A_NUMBER,
  WATERMARK_PAGES_NO_TEXT,
  WATERMARK_PAGES_OPACITY,
  WATERMARK_PAGES_OPACITY_RANGE,
  WATERMARK_PAGES_ROTATION,
  WATERMARK_PAGES_SIZE,
  WATERMARK_PAGES_SIZE_RANGE,
  WATERMARK_PAGES_TEXT,
  WATERMARK_PICTURE,
  WATERMARK_PICTURE_CHOOSE,
  WATERMARK_PICTURE_CHOOSE_ANOTHER,
  WATERMARK_PICTURE_CHOSEN,
  WATERMARK_PICTURE_KEPT,
  WATERMARK_PICTURE_MISSING,
  WATERMARK_PICTURE_NOTE,
  WATERMARK_PICTURE_SIZE,
  WATERMARK_PICTURE_SIZE_RANGE,
  WATERMARK_WITH,
} from '../messages/en.js';
import { attemptProblem, useAttempt } from '../primitives/attempt.js';
import { Button } from '../primitives/Button.js';
import { DialogFooter, DialogRow } from '../primitives/Dialog.js';
import { Input } from '../primitives/Input.js';
import { Problem } from '../primitives/Problem.js';
import { SegmentedControl } from '../primitives/SegmentedControl.js';
import type { DialogAnswering } from '../registries/dialogs.js';
import { PageScopeChoice } from './PageScopeChoice.js';
import { StampColourRow } from './StampColourRow.js';
import { WATERMARK_STANDARD_HEX } from './stampColours.js';
import { DEFAULT_STAMP_FAMILY, StampFontRow } from './StampFontRow.js';
import type { PickedWatermark, WatermarkAnswers, WatermarkDraft, WatermarkRecord } from './watermarkPagesResult.js';

/** What the three numeric fields hold while they are being typed, for words and for a picture alike. */
type Appearance = WatermarkDraft['words'];

/**
 * The appearance a watermark has unless the person changes it.
 *
 * Chosen so the dialog is usable by typing one word: a 45° diagonal at 30%
 * opacity is what every application this one replaces draws, and a person who
 * wants exactly that should not have to fill three more fields to get it.
 *
 * A PICTURE'S ARE ITS OWN (ADR-0300): upright, because a logo or a photograph turned 45° is not what anybody means by
 * one, and half the page wide or tall, at the same 30%.
 *
 * These are **defaults for a control**, not tokens: they describe content
 * written into a document another reader will open, which is what §10.2's rule
 * about raw values in components is scoped away from.
 */
const DEFAULTS: Readonly<Record<WatermarkDraft['kind'], Appearance>> = {
  text: { opacity: '30', rotationDegrees: '45', size: '48' },
  picture: { opacity: '30', rotationDegrees: '0', size: '50' },
};

/** The largest number each kind's size field takes, in its own unit: points for words, per cent of the page for a picture. */
const LARGEST_SIZE: Readonly<Record<WatermarkDraft['kind'], number>> = { text: 1000, picture: percentOfFraction(MAX_WATERMARK_SCALE) };

/**
 * The watermark dialog's body — words or a picture, how it looks, and a scope.
 *
 * ## OPACITY IS A PERCENTAGE HERE AND A FRACTION ON THE WIRE, and so is a picture's size
 *
 * `watermarkPagesSchema` carries `0…1`, and a person types `30`. The conversion
 * happens here, once, at the point the two units meet — which is the shape the
 * wired-tools rule's own blind spot calls for: *a third thing that states the
 * correspondence*, rather than a literal at a call site that nothing can
 * compare. Here the correspondence is `percent / 100` in a single named
 * function, so a field reading `30` and a command carrying `0.3` cannot come
 * apart without this line changing.
 *
 * The unit is in the label, so nothing about the field asks the reader to guess.
 *
 * ## An empty field is the DEFAULT, and a wrong one is not
 *
 * `CropPagesBody`'s distinction with a different filling: there an empty margin
 * means *do not crop this edge*, because zero is a meaningful answer. A
 * watermark at zero opacity or zero size is not an operation anybody wants, so
 * an empty field falls back to the default rather than to zero. Text that is
 * not a number is a mistake and is named, and only that state disables the
 * control.
 *
 * ## *Choose a picture…* is an ANSWER, and the window comes back as it was
 *
 * The file window is the system's and main opens it, so this answers with everything it holds and is asked again with
 * the picture's name ({@link WatermarkDraft}). The two kinds keep their own words and numbers, so switching between them
 * loses neither.
 *
 * A default export because `declareDialog` takes a `lazy()` component.
 */
export default function WatermarkPagesBody({
  pages,
  fonts,
  editing,
  picked,
  draft,
  resolve,
}: {
  readonly pages: readonly number[];
  readonly fonts?: ReadFontList | undefined;
  /** The recorded settings of the watermark being edited (ADR-0246 Decision 3); absent, this adds one. */
  readonly editing?: WatermarkRecord | undefined;
  /** The picture main picked for this window, by its file's name. */
  readonly picked?: PickedWatermark | undefined;
  /** The window as it stood when a picture was asked for. */
  readonly draft?: WatermarkDraft | undefined;
} & DialogAnswering<WatermarkAnswers>): ReactElement {
  const { _ } = useLingui();
  const [held, setHeld] = useState<WatermarkDraft>(() => draft ?? openedWith(editing));
  const change = (part: Partial<WatermarkDraft>): void => {
    setHeld((now) => ({ ...now, ...part }));
  };
  const { kind } = held;
  const look = kind === 'text' ? held.words : held.picture;
  const changeLook = (part: Partial<Appearance>): void => {
    setHeld((now) =>
      now.kind === 'text' ? { ...now, words: { ...now.words, ...part } } : { ...now, picture: { ...now.picture, ...part } },
    );
  };

  // THE PICTURE THE ACTION WOULD USE: the one chosen here, or on Edit the one already on the pages.
  const keptPicture = editing !== undefined && !('text' in editing);
  const trimmed = held.text.trim();
  const missing = kind === 'text' ? trimmed.length === 0 : picked === undefined && !keptPicture;
  const parsed = readAppearance(kind, look);
  const attempt = useAttempt();
  // A WRONG APPEARANCE is said as typed and disables the action; NO TEXT and NO PICTURE only once the action is pressed
  // (`attempt.ts`).
  const invalid = parsed === null ? appearanceProblem(kind, look) : undefined;
  const problem = attemptProblem(attempt, invalid, missing, kind === 'text' ? WATERMARK_PAGES_NO_TEXT : WATERMARK_PICTURE_MISSING);
  const subjectField = useRef<HTMLDivElement>(null);
  const opacityField = useRef<HTMLDivElement>(null);
  const rotationField = useRef<HTMLDivElement>(null);
  const sizeField = useRef<HTMLDivElement>(null);
  /** The field the sentence is about: the missing words or picture, else the first appearance field that is wrong. */
  const wrongField =
    invalid === undefined
      ? subjectField
      : invalid === WATERMARK_PAGES_OPACITY_RANGE || readNumber(look.opacity, DEFAULTS[kind].opacity) === null
        ? opacityField
        : invalid === WATERMARK_PAGES_SIZE_RANGE ||
            invalid === WATERMARK_PICTURE_SIZE_RANGE ||
            readNumber(look.size, DEFAULTS[kind].size) === null
          ? sizeField
          : rotationField;

  const number = (
    field: RefObject<HTMLDivElement | null>,
    label: MessageKey,
    value: string,
    onValueChange: (next: string) => void,
  ): ReactElement => (
    <div ref={field}>
      <DialogRow label={label}>
        <Input label={label} labelShownBeside value={value} onValueChange={onValueChange} />
      </DialogRow>
    </div>
  );

  return (
    <div className="m-watermark-pages">
      <DialogRow label={WATERMARK_WITH}>
        <SegmentedControl<WatermarkDraft['kind']>
          label={WATERMARK_WITH}
          options={[
            { value: 'text', label: WATERMARK_PAGES_TEXT },
            { value: 'picture', label: WATERMARK_PICTURE },
          ]}
          value={kind}
          onChange={(next) => {
            change({ kind: next });
            attempt.forget();
          }}
        />
      </DialogRow>
      <div ref={subjectField}>
        {kind === 'text' ? (
          <DialogRow label={WATERMARK_PAGES_TEXT}>
            <Input
              label={WATERMARK_PAGES_TEXT}
              labelShownBeside
              opensFocused
              value={held.text}
              onValueChange={(next) => {
                change({ text: next });
              }}
            />
          </DialogRow>
        ) : (
          <DialogRow
            label={WATERMARK_PICTURE}
            {...(picked !== undefined
              ? { note: WATERMARK_PICTURE_CHOSEN, noteValues: { name: picked.name } }
              : { note: keptPicture ? WATERMARK_PICTURE_KEPT : WATERMARK_PICTURE_NOTE })}
          >
            <Button
              label={missing ? WATERMARK_PICTURE_CHOOSE : WATERMARK_PICTURE_CHOOSE_ANOTHER}
              onClick={() => {
                resolve({ pick: held });
              }}
            />
          </DialogRow>
        )}
      </div>
      {number(opacityField, WATERMARK_PAGES_OPACITY, look.opacity, (next) => {
        changeLook({ opacity: next });
      })}
      {number(rotationField, WATERMARK_PAGES_ROTATION, look.rotationDegrees, (next) => {
        changeLook({ rotationDegrees: next });
      })}
      {kind === 'text' ? (
        <StampFontRow
          fonts={fonts}
          value={held.family}
          onPick={(family) => {
            change({ family });
          }}
        />
      ) : null}
      {number(sizeField, kind === 'text' ? WATERMARK_PAGES_SIZE : WATERMARK_PICTURE_SIZE, look.size, (next) => {
        changeLook({ size: next });
      })}
      {kind === 'text' ? (
        <StampColourRow
          value={held.colour}
          onPick={(colour) => {
            change({ colour });
          }}
          standardHex={WATERMARK_STANDARD_HEX}
        />
      ) : null}
      <Problem
        about={{ within: wrongField }}
        focusField={invalid === undefined && problem !== undefined}
        message={problem === undefined ? undefined : _(problem)}
      />
      {/* EDIT NAMES NO SCOPE: it redraws on every page the watermark is on, which the command took from the read. */}
      {editing === undefined ? (
        <PageScopeChoice
          className="m-watermark-pages__scope"
          pages={pages}
          every={held.everyPage}
          onChange={(everyPage) => {
            change({ everyPage });
          }}
        />
      ) : (
        <p>{_(STAMP_EDIT_PAGES)}</p>
      )}
      <DialogFooter>
        <Button
          label={editing === undefined ? WATERMARK_PAGES_APPLY : STAMP_EDIT_APPLY}
          variant="primary"
          disabled={invalid !== undefined}
          onClick={() => {
            attempt.attempt();
            // GUARDED, for `CropPagesBody`'s reason: the schema behind `resolve`
            // refuses an opacity above 1 and empty text, and a mismatch would be
            // a thrown `DialogResultRejected` over the user's document.
            if (parsed === null || missing) return;
            const scope = held.everyPage ? ('all' as const) : [...pages];
            const { opacity, rotationDegrees, size } = parsed;
            if (kind === 'text') {
              resolve({
                pages: scope,
                text: trimmed,
                family: held.family,
                opacity,
                rotationDegrees,
                fontSize: size,
                ...(held.colour === undefined ? {} : { colour: held.colour }),
              });
              return;
            }
            resolve({
              pages: scope,
              opacity,
              rotationDegrees,
              scale: fractionOfPercent(size),
              ...(picked === undefined ? {} : { picked: picked.handle }),
            });
          }}
        />
      </DialogFooter>
    </div>
  );
}

/**
 * The one place the percentage a person types becomes the fraction the command
 * carries.
 *
 * Named rather than written inline at the `resolve` above, because the two
 * halves of this feature live either side of a boundary and the unit is what
 * changes across it — which is exactly where the wired pair's blind spot is. A
 * literal `/ 100` at the call site is a number nothing can compare; this is a
 * function both a reader and a test can name.
 */
function fractionOfPercent(percent: number): number {
  return percent / 100;
}

/** {@link fractionOfPercent} the other way, for a recorded watermark's numbers, to two places as a person types them. */
function percentOfFraction(fraction: number): number {
  return Math.round(fraction * 10_000) / 100;
}

/** The window as it opens: on its defaults, with the recorded watermark's kind and fields filled for Edit. */
function openedWith(editing: WatermarkRecord | undefined): WatermarkDraft {
  const empty: WatermarkDraft = {
    kind: 'text',
    text: '',
    family: DEFAULT_STAMP_FAMILY,
    words: DEFAULTS.text,
    picture: DEFAULTS.picture,
    everyPage: true,
  };
  if (editing === undefined) return empty;
  const shared = { opacity: String(percentOfFraction(editing.opacity)), rotationDegrees: String(editing.rotationDegrees) };
  if (!('text' in editing)) {
    return { ...empty, kind: 'picture', picture: { ...shared, size: String(percentOfFraction(editing.scale)) } };
  }
  return {
    ...empty,
    text: editing.text,
    family: editing.family,
    words: { ...shared, size: String(editing.fontSize) },
    ...(editing.colour === undefined ? {} : { colour: editing.colour }),
  };
}

/** The parsed appearance, opacity as the command's fraction and the size in its field's own unit, or `null` if one is wrong. */
function readAppearance(
  kind: WatermarkDraft['kind'],
  look: Appearance,
): { readonly opacity: number; readonly rotationDegrees: number; readonly size: number } | null {
  const opacity = readNumber(look.opacity, DEFAULTS[kind].opacity);
  const rotation = readNumber(look.rotationDegrees, DEFAULTS[kind].rotationDegrees, { signed: true });
  const size = readNumber(look.size, DEFAULTS[kind].size);
  if (opacity === null || rotation === null || size === null) return null;

  // THE COMMAND'S OWN BOUNDS, checked before `resolve` sees them. The schema
  // would refuse these too, and it refuses by throwing at the user; refusing
  // here disables a button and says which field is wrong.
  if (opacity > 100) return null;
  if (size <= 0 || size > LARGEST_SIZE[kind]) return null;
  if (rotation < -360 || rotation > 360) return null;

  return { opacity: fractionOfPercent(opacity), rotationDegrees: rotation, size };
}

/**
 * One field's number, falling back to its default when empty.
 *
 * A PATTERN, not `parseFloat`, for `CropPagesBody`'s reason: `parseFloat` reads
 * `12abc` as 12, which is the quiet-drop failure `parsePageRanges` refuses.
 */
function readNumber(
  text: string,
  fallback: string,
  options: { readonly signed?: boolean } = {},
): number | null {
  const value = text.trim().length === 0 ? fallback : text.trim();
  const pattern = options.signed === true ? /^-?\d+(?:\.\d+)?$/u : /^\d+(?:\.\d+)?$/u;
  if (!pattern.test(value)) return null;
  return Number(value);
}

/**
 * Which sentence a wrong appearance deserves.
 *
 * Three states rather than one, because *that is not a number* is unhelpful
 * about an opacity of `150`, which plainly is one. No text is not among them:
 * it is a missing entry, said only once the person presses the action
 * (`attempt.ts`), where these are said as they are typed.
 */
function appearanceProblem(kind: WatermarkDraft['kind'], look: Appearance): MessageKey {
  const opacity = readNumber(look.opacity, DEFAULTS[kind].opacity);
  if (opacity !== null && opacity > 100) return WATERMARK_PAGES_OPACITY_RANGE;
  const size = readNumber(look.size, DEFAULTS[kind].size);
  if (size !== null && (size <= 0 || size > LARGEST_SIZE[kind])) {
    return kind === 'text' ? WATERMARK_PAGES_SIZE_RANGE : WATERMARK_PICTURE_SIZE_RANGE;
  }
  return WATERMARK_PAGES_NOT_A_NUMBER;
}
