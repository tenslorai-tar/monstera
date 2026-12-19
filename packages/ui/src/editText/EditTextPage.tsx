import type { DocVersion } from '@monstera/shared';
import { type ReactElement, useCallback, useEffect, useReducer, useState } from 'react';

import type { OverlayPage } from '../annotations/annotationSpace.js';
import { useSettledRead } from '../useSettledPages.js';
import type { PatchArea } from './AreaPatch.js';
import type { TextBlock } from '../textBlock.js';
import type { PageBlocks, PageUnread, TextEditing } from './editing.js';
import { EditTextLayer } from './EditTextLayer.js';
import type { ShownPage } from './pdfjsFaces.js';

/** A read of a page's blocks, and the version it was read at; `unread` for a read that gave none, and whose failure it was. */
interface BlocksAnswer {
  readonly version: DocVersion;
  readonly blocks: PageBlocks | undefined;
  readonly unread: PageUnread | undefined;
}

/**
 * One page's editing surface: reads the page's blocks at the version on screen and draws {@link EditTextLayer} over them.
 *
 * ## The answer carries the question it answers
 *
 * A read resolving after the version moved is discarded, because blocks read at version 4 outlined over the page at
 * version 5 would put an editor over words that are not there. While the page's drawing is older than the document AND
 * an editor on it holds words it wrote and the page has not drawn yet, the page keeps THAT editor's read
 * ([ADR-0261](../../../../docs/DECISIONS/0261-a-page-command-is-shown-at-once-from-the-pages-already-drawn.md)
 * Decision 7), so no frame shows the old words with no editor over them.
 */
export function EditTextPage({
  page,
  geometry,
  editing,
  paperAt,
  pictureNoted,
  drawn,
  shown,
  paused,
  patch,
}: {
  readonly page: number;
  /** Draws one area of the page at the newest version, so a written editor need not wait for the page (`AreaPatch`). */
  readonly patch?: PatchArea;
  /** Whether no scroll is moving, before which the page's blocks are not read (`useSettledRead`). */
  readonly paused: boolean;
  /** The text PDF.js shows on the page and the face it loaded for each piece (`pdfjsFaces.ts`), at the version it shows. */
  readonly shown?: () => Promise<ShownPage | undefined>;
  /** The version the page on screen is drawn from, `undefined` before it is drawn. */
  readonly drawn: DocVersion | undefined;
  readonly geometry: OverlayPage;
  readonly editing: TextEditing;
  /** Whether the page's own note says it is a picture and offers recognition. */
  readonly pictureNoted: boolean;
  /** The paper's colour at a point, in CSS pixels from the page's corner; `undefined` where nothing is drawn yet. */
  readonly paperAt: (x: number, y: number) => string | undefined;
}): ReactElement {
  const [answers, setAnswers] = useState<{ readonly current?: BlocksAnswer; readonly previous?: BlocksAnswer }>({});
  const [holding, setHolding] = useState<DocVersion | undefined>();
  const { read, version } = editing;
  const behind = drawn !== undefined && drawn < version && holding !== undefined;
  const kept = behind ? [answers.current, answers.previous].find((each) => each?.version === holding) : undefined;
  const answer = kept ?? (answers.current?.version === version ? answers.current : undefined);
  // ONE FUNCTION PER PAGE AND EDITING, so the layer's read of the page's objects runs once per write.
  const pageObjects = useCallback((within: TextBlock['box']) => editing.objects(page, within), [editing, page]);
  const reads = useSettledRead(paused, version);
  /** Counts the person's *Try again* presses after a read that failed: each reads the page once more. */
  const [attempt, again] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!reads) return;
    let current = true;
    void read(page).then((found) => {
      if (!current) return;
      const answered: BlocksAnswer =
        found !== undefined && 'unread' in found ? { version, blocks: undefined, unread: found } : { version, blocks: found, unread: undefined };
      setAnswers((had) => {
        const previous = had.current !== undefined && had.current.version !== version ? had.current : had.previous;
        return previous === undefined ? { current: answered } : { previous, current: answered };
      });
    });
    return () => {
      current = false;
    };
  }, [attempt, page, read, reads, version]);

  return (
    <EditTextLayer
      adding={editing.adding}
      blocks={answer?.blocks}
      fallbackFace={editing.fallbackFace}
      {...(editing.familiesOf === undefined ? {} : { familiesOf: editing.familiesOf })}
      geometry={geometry}
      native={editing.native}
      objects={pageObjects}
      onAdded={editing.onAdded}
      onCommit={(block, text, read, formatting) => editing.onCommit(page, block, text, read, formatting)}
      onHolding={setHolding}
      onInsert={(insert, read) => editing.onInsert(page, insert, read)}
      onLeave={editing.onLeave}
      onRecognise={() => {
        editing.onRecognise(page);
      }}
      onRestructure={(edits, read, form, keptFamily) => editing.onRestructure(page, edits, read, form, keptFamily)}
      page={page}
      paperAt={paperAt}
      pictureNoted={pictureNoted}
      blockFaces={(block, read) => editing.blockFaces(page, block, read)}
      {...(drawn === undefined ? {} : { drawn })}
      {...(patch === undefined ? {} : { patch })}
      {...(shown === undefined ? {} : { shown })}
      spell={editing.spell}
      onReadAgain={again}
      {...(answer?.unread === undefined ? {} : { unread: answer.unread })}
    />
  );
}
