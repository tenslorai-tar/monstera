// @vitest-environment happy-dom
import { I18nProvider } from '@lingui/react';
import { type ContractClient, clientOver } from '@monstera/contract';
import { asDocId, asDocVersion, err, ok } from '@monstera/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { AnnotationsPanel } from './AnnotationsPanel.js';
import { activateCatalogue, i18n } from './i18n.js';
import { EN } from './messages/en.js';

const DOC = asDocId('00000000-0000-4000-8000-0000000000dd');

/**
 * The annotations panel.
 *
 * The client is built from the CONTRACT, so every answer these cases invent
 * goes through the real schemas — a panel expecting a shape the channel cannot
 * carry fails here rather than in the product, and a `kind` outside the closed
 * union cannot be written at all.
 */
function clientAnswering(
  annotations: readonly unknown[],
  options: { refuse?: boolean; truncated?: boolean; version?: number } = {},
): { client: ContractClient; asked: unknown[] } {
  const asked: unknown[] = [];
  // THE PLACE AND THE STYLE, FILLED IN HERE RATHER THAN AT TWELVE CALL SITES.
  // The channel carries `rect` because the eraser hit-tests against it and
  // `style` because the comment styles panel shows it; THIS panel reads
  // neither, so a rectangle and a colour in each fixture would be numbers every
  // case had to carry and no case could assert. `null` is a value the channel
  // really answers — a page that displays no region — and it is the one that
  // would break a panel which had quietly started depending on a place.
  const rows = annotations.map((row) =>
    typeof row === 'object' && row !== null
      ? {
          rect: null,
          style: { colour: [1, 0, 0], opacity: 1, borderWidth: 2 },
          // ANSWERING NOTHING BY DEFAULT, and before the spread so a case about
          // a thread can say otherwise. Unlike the two above it this one IS
          // read here, so the default is the ordinary case rather than a value
          // no case asserts.
          inReplyTo: null,
          // NAMING NOBODY, UNDATED AND NORMAL by default, before the spread so the case about the
          // author can say otherwise (ADR-0103). The panel reads the author and neither of the others.
          author: '',
          created: null,
          blend: 'normal',
          ...row,
        }
      : row,
  );
  const client = clientOver((id, params) => {
    if (id !== 'document.annotations') throw new Error(`unexpected channel ${id}`);
    asked.push(params);
    return Promise.resolve(
      options.refuse === true
        ? err({ code: 'document-poisoned' })
        : ok({
            version: asDocVersion(options.version ?? 1),
            annotations: rows,
            next: null,
            truncated: options.truncated ?? false,
          }),
    );
  });
  return { client, asked };
}

function Wrapped({ children }: { children: ReactNode }): ReactElement {
  activateCatalogue('en', EN);
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>;
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/**
 * Renders the panel over one answer and records what it asked the shell to do.
 *
 * `removes` carries whole handles rather than indices, because the case that
 * matters is about which THREE numbers travel together.
 */
async function panel(
  annotations: readonly unknown[],
  options: { refuse?: boolean; truncated?: boolean; version?: number } = {},
): Promise<{ jumps: number[]; removes: unknown[]; asked: unknown[] }> {
  const { client, asked } = clientAnswering(annotations, options);
  const jumps: number[] = [];
  const removes: unknown[] = [];
  render(
    <Wrapped>
      <AnnotationsPanel
        client={client}
        docId={DOC}
        onJump={(page): void => {
          jumps.push(page);
        }}
        onRemove={(handle): void => {
          removes.push(handle);
        }}
        version={asDocVersion(options.version ?? 1)}
      />
    </Wrapped>,
  );
  await settle();
  return { jumps, removes, asked };
}

describe('AnnotationsPanel', () => {
  it('names each annotation by its kind and the page a READER counts it as', async () => {
    // PDF.js and every user-facing surface number pages from 1; the channel
    // carries zero-based indices. `pageNumbering.ts` is where the two meet, and
    // a panel that showed the raw index would be off by one on every row — the
    // defect this build has shipped once, in the other direction.
    await panel([
      { page: 0, index: 0, kind: 'square', contents: '', authored: true },
      { page: 4, index: 0, kind: 'ink', contents: '', authored: true },
    ]);

    expect(screen.getByText('Rectangle on page 1')).toBeTruthy();
    expect(screen.getByText('Freehand on page 5')).toBeTruthy();
  });

  it('labels a kind it did not write as an annotation, not as unknown', async () => {
    // A row reading *Unknown* tells a reader the application is confused;
    // *Annotation* tells them a comment is there and which page to look at,
    // which is what the panel is for.
    await panel([{ page: 2, index: 0, kind: 'other', contents: '', authored: false }]);
    expect(screen.getByText('Annotation on page 3')).toBeTruthy();
  });

  it('jumps to the page a row names, zero-based as the shell expects', async () => {
    const { jumps } = await panel([
      { page: 4, index: 0, kind: 'square', contents: '', authored: true },
    ]);
    screen.getByRole('button', { name: /page 5/u }).click();
    // FIVE ON SCREEN, FOUR IN THE CALL. The two halves of the correspondence in
    // one case, which is the only place they meet.
    expect(jumps).toStrictEqual([4]);
  });

  it('shows WHO made each mark where the document names someone, and nothing where it names nobody', async () => {
    // The owner's request for this panel (ADR-0103). Two rows: one naming its author, one naming
    // nobody — so a panel that printed an author on every row, or on none, fails here.
    await panel([
      { page: 0, index: 0, kind: 'square', contents: '', authored: true, author: 'Priya Raman' },
      { page: 0, index: 1, kind: 'square', contents: '', authored: true },
    ]);
    const authors = [...document.querySelectorAll('[data-annotation-author]')].map((element) => element.textContent);
    expect(authors).toStrictEqual(['Priya Raman']);
  });

  it('shows an annotation’s note when it has one', async () => {
    await panel([
      { page: 0, index: 0, kind: 'square', contents: 'check this figure', authored: false },
    ]);
    expect(screen.getByText('check this figure')).toBeTruthy();
  });

  it('says which rows came with the document, and says it of those rows only', async () => {
    // THE `srcRef` MARK, RENDERED (ADR-0043). Both kinds in one list, which is
    // the direction: a panel that badged every row and a panel that badged none
    // each satisfy half of this, and either would pass a fixture carrying one
    // annotation. The assertion is on the count and on WHICH row carries it.
    await panel([
      { page: 0, index: 0, kind: 'square', contents: '', authored: true },
      { page: 1, index: 0, kind: 'other', contents: '', authored: false },
    ]);
    const badges = document.querySelectorAll('[data-annotation-foreign]');
    expect(badges).toHaveLength(1);
    // The badge sits inside the row it describes, so this is what says the
    // panel labelled the foreign one rather than merely rendering one badge.
    expect(badges[0]?.closest('li')?.textContent).toContain('page 2');
  });

  it('marks a REPLY as one, and says which mark it answers', async () => {
    // A reply carries its parent's rectangle, so both rows name the same kind
    // on the same page — without this badge the list reads as having repeated
    // itself. Both kinds of row are in the fixture for the foreign badge's
    // reason: a panel that marked every row and a panel that marked none each
    // satisfy half of the claim against a list carrying one annotation.
    await panel([
      { page: 0, index: 0, kind: 'sticky-note', contents: 'the question', authored: true },
      { page: 0, index: 1, kind: 'sticky-note', contents: 'the answer', authored: true, inReplyTo: 0 },
    ]);
    const marks = document.querySelectorAll('[data-annotation-reply]');
    expect(marks).toHaveLength(1);
    // THE ANSWERED INDEX, not merely that something is a reply. A badge on the
    // right row carrying the wrong target is the defect this could have, and
    // asserting only the count cannot see it.
    expect(marks[0]?.getAttribute('data-annotation-reply')).toBe('0');
    expect(marks[0]?.closest('li')?.textContent).toContain('the answer');
  });

  it('says the list was CUT rather than showing a short list as complete', async () => {
    // A panel headed *the annotations in this document* that quietly showed
    // some of them is the display-only sin in a list, and the flag exists
    // precisely because the renderer cannot tell *this document has that many*
    // from *the walk stopped*.
    await panel([{ page: 0, index: 0, kind: 'square', contents: '', authored: true }], { truncated: true });
    expect(screen.getByText(/the rest are not listed/u)).toBeTruthy();
  });

  it('CONTROL: an untruncated list says nothing of the kind', async () => {
    // Without this the case above is satisfied by a panel that always shows the
    // notice — which would tell every reader their list is incomplete.
    await panel([{ page: 0, index: 0, kind: 'square', contents: '', authored: true }]);
    expect(screen.queryByText(/the rest are not listed/u)).toBeNull();
  });

  it('separates a document with no annotations from one it could not read', async () => {
    // Collapsing the two makes the second invisible, which is the reassuring
    // answer for a document that is busy or poisoned.
    await panel([]);
    expect(screen.getByText('This document has no annotations.')).toBeTruthy();
  });

  it('says the failure is Monstera’s when the ask was refused, and *Try again* asks once more', async () => {
    const { asked } = await panel([], { refuse: true });
    const said = screen.getByText(/Something went wrong in Monstera/u).textContent;
    // NEVER THE DOCUMENT'S FAULT: nothing here says the document could not be read.
    expect(said).not.toMatch(/could not be read|not readable|damaged/u);
    expect(asked).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    // THE CALL, because the sentence is the same before and after a retry that is refused again.
    expect(asked).toHaveLength(2);
  });

  it('asks about the document rather than a page, which is what the panel lists', async () => {
    const { asked } = await panel([]);
    expect(asked).toStrictEqual([{ docId: DOC, from: 0 }]);
  });

  it('dispatches the HANDLE its row was drawn from, not the row position', async () => {
    // THE UI HALF OF THE WIRED PAIR, and the case is about which numbers
    // travel. The second row's list position is 1 and its walk index is 0,
    // because it is the first annotation on a different page — so a panel that
    // sent the position would delete the wrong annotation on every document
    // whose comments are not all on page one. The fixture is built to make
    // those two numbers differ; if they matched, the case would pass for an
    // implementation that had never read `index` at all.
    const { removes } = await panel([
      { page: 0, index: 0, kind: 'square', contents: '', authored: true },
      { page: 3, index: 0, kind: 'ink', contents: '', authored: true },
    ]);

    // THE SECOND ROW'S CONTROL, narrowed rather than asserted: a cast and a `!`
    // are both lint errors here, and the throw is better than either — a
    // fixture that rendered one row is a broken case, and this says so instead
    // of clicking `undefined`.
    const [, second] = screen.getAllByRole('button', { name: 'Remove this annotation' });
    if (second === undefined) throw new Error('the panel rendered fewer than two rows');
    fireEvent.click(second);

    expect(removes).toStrictEqual([{ page: 3, index: 0, version: 1 }]);
  });

  it('sends the version the LIST was read at, which is what makes the refusal reachable', async () => {
    // The handle's third number, and it is the one a renderer could most easily
    // supply from the wrong place. The panel is given a shell version of 7 and
    // an answer carrying 7; a value taken from anywhere else is still 7, so the
    // fixture cannot separate them and this case does not claim to.
    //
    // What it pins is that the version TRAVELS. A handle of two numbers reaches
    // the kernel, is compared against nothing, and the guard ADR-0041 Decision 2
    // describes is unreachable while every test stays green.
    const { removes } = await panel([{ page: 0, index: 2, kind: 'square', contents: '', authored: true }], {
      version: 7,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove this annotation' }));

    expect(removes).toStrictEqual([{ page: 0, index: 2, version: 7 }]);
  });

  it('renders nothing at all with no document open', () => {
    const { client } = clientAnswering([]);
    const { container } = render(
      <Wrapped>
        <AnnotationsPanel
          client={client}
          docId={undefined}
          onJump={() => undefined}
          onRemove={() => undefined}
          version={undefined}
        />
      </Wrapped>,
    );
    expect(container.querySelector('.m-annotations-panel')).toBeNull();
  });
});
