// @vitest-environment happy-dom
import { I18nProvider } from '@lingui/react';
import { type ContractClient, clientOver } from '@monstera/contract';
import { asDocId, asDocVersion, err, ok } from '@monstera/shared';
import { act, fireEvent, render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LinksPanel, addressPieces } from './LinksPanel.js';
import { activateCatalogue, i18n } from './i18n.js';
import { EN } from './messages/en.js';

const DOC = asDocId('00000000-0000-4000-8000-0000000000cc');

/**
 * The links panel.
 *
 * The client is built from the CONTRACT, so every answer these cases invent
 * goes through the real schemas — a panel that expected a shape the channel
 * cannot carry would fail here rather than in the product.
 */
function clientAnswering(
  links: readonly unknown[],
  options: { refuse?: boolean } = {},
): { client: ContractClient; asked: unknown[]; sent: string[] } {
  const asked: unknown[] = [];
  // Every channel the panel reached, recorded BEFORE the refusal below, so a case can assert a press sent nothing
  // even where the throw would land in a click handler and read as nothing having happened.
  const sent: string[] = [];
  const client = clientOver((id, params) => {
    sent.push(id);
    if (id !== 'document.pageLinks') throw new Error(`unexpected channel ${id}`);
    asked.push(params);
    return Promise.resolve(
      options.refuse === true
        ? err({ code: 'document-busy' })
        : ok({ version: asDocVersion(1), links, next: null, truncated: false }),
    );
  });
  return { client, asked, sent };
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

const INTERNAL = { kind: 'internal', page: 4, bounds: { x0: 1, y0: 2, x1: 3, y1: 4 }, outline: 'thin' };
const EXTERNAL = {
  kind: 'external',
  uri: 'https://example.org/thing',
  bounds: { x0: 5, y0: 6, x1: 7, y1: 8 },
  outline: 'dashed',
  colour: [1, 0, 0],
};

describe('LinksPanel', () => {
  it('asks for the page the READER is on, not a fixed one', async () => {
    const { client, asked } = clientAnswering([]);
    render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={7} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();

    // A panel that sent a literal would pass every case below and describe the
    // wrong page for every reader not on it — the same off-by-one class the
    // rotate command shipped with, arriving in a request rather than an index.
    expect(asked).toStrictEqual([{ docId: DOC, page: 7, from: 0 }]);
  });

  it('reads a page’s links in PARTS whole, and says when the host stopped', async () => {
    // JOURNAL, *No document-size refusals*, table A row 7: past 4,096 links the page's every link was unreadable.
    const asked: unknown[] = [];
    const client = clientOver((id, params) => {
      if (id !== 'document.pageLinks') throw new Error(`unexpected channel ${id}`);
      asked.push(params);
      const from = (params as { from: number }).from;
      return Promise.resolve(
        from === 0
          ? ok({ version: asDocVersion(1), links: [INTERNAL], next: 1, truncated: false })
          : ok({ version: asDocVersion(1), links: [EXTERNAL], next: null, truncated: true }),
      );
    });
    const { container } = render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={2} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();
    await settle();

    expect(container.querySelectorAll('.m-links-list li')).toHaveLength(2);
    expect(container.textContent).toContain('example.org/thing');
    expect(container.textContent).toContain('more links than can be read');
    // CONTROL: the second row came from the second part, asked from where the first said.
    expect(asked).toStrictEqual([
      { docId: DOC, page: 2, from: 0 },
      { docId: DOC, page: 2, from: 1 },
    ]);
  });

  it('FOLLOWS an internal link to its zero-based page, through the one route', async () => {
    // The UI half of this feature's pair. The kernel's half proves the engine
    // resolves a destination; this proves the panel hands that page on.
    const follow = vi.fn();
    const { client } = clientAnswering([INTERNAL]);
    const { container } = render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={0} onFollow={follow} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();

    const button = container.querySelector('.m-links-item');
    // LABELLED 5, HANDS ON 4. A person reads 1-based page numbers and the
    // contract carries 0-based indices, and asserting both in one case is what
    // makes the conversion visible — either alone reads as correct.
    expect(button?.textContent).toBe('Go to page 5');
    (button as HTMLButtonElement | null)?.click();
    expect(follow).toHaveBeenCalledWith({ page: 0, index: 0, link: INTERNAL });
  });

  it('an external link is a CONTROL that hands on the link by its place, and opens nothing itself (ADR-0167)', async () => {
    // Invariant 24's *until the user asks, for that item*: pressing it is the asking, and what happens next — the
    // dialog naming the address, then `main` opening it — is `followLink`'s, the route the page takes too. The panel
    // sends nothing to main on its own.
    const follow = vi.fn();
    const { client, sent } = clientAnswering([EXTERNAL]);
    const { container } = render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={0} onFollow={follow} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();

    const button = container.querySelector<HTMLButtonElement>('.m-links-external');
    expect(button?.tagName).toBe('BUTTON');
    expect(button?.textContent).toBe('Opens https://example.org/thing');
    const before = [...sent];
    button?.click();
    expect(follow).toHaveBeenCalledWith({ page: 0, index: 0, link: EXTERNAL });
    expect(sent).toStrictEqual(before);
  });

  it('CONTROL: with both kinds present, each is a control naming its OWN place', async () => {
    // A panel handing every press the first link's place would follow the wrong one on any page with two.
    const follow = vi.fn();
    const { client } = clientAnswering([INTERNAL, EXTERNAL]);
    const { container } = render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={0} onFollow={follow} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons).toHaveLength(2);
    buttons[1]?.click();
    expect(follow).toHaveBeenCalledWith({ page: 0, index: 1, link: EXTERNAL });
  });

  it('says a REFUSAL differently from an empty page', async () => {
    // "This page has no links" and "we could not ask" are different things to
    // tell a reader, and collapsing them hides the second — which is the
    // reassuring answer for a document that is busy or poisoned.
    const empty = clientAnswering([]);
    const { container: emptyPanel } = render(
      <Wrapped>
        <LinksPanel client={empty.client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();
    expect(emptyPanel.querySelector('.m-links-empty')?.textContent).toBe(
      'This page has no links.',
    );

    const refused = clientAnswering([], { refuse: true });
    const { container: refusedPanel } = render(
      <Wrapped>
        <LinksPanel client={refused.client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();
    expect(refusedPanel.querySelector('.m-links-empty')?.textContent).toBe(
      'Something went wrong in Monstera, so this page’s links aren’t shown. Try again',
    );
  });

  it('renders NOTHING with no document, and asks for nothing', async () => {
    const { client, asked } = clientAnswering([INTERNAL]);
    const { container } = render(
      <Wrapped>
        <LinksPanel client={client} docId={undefined} page={undefined} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();

    expect(container.querySelector('.m-links-panel')).toBeNull();
    expect(asked).toStrictEqual([]);
  });

  it('does not show the PREVIOUS pages links while the next answer is in flight', async () => {
    // Stale links look exactly like current ones, which is why the state
    // carries the page it describes. A panel that kept the old list would
    // offer a reader a jump computed from a page they have left.
    const { client } = clientAnswering([INTERNAL]);
    const { container, rerender } = render(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    await settle();
    expect(container.querySelectorAll('.m-links-item')).toHaveLength(1);

    // Re-rendered on a new page WITHOUT letting the answer land.
    rerender(
      <Wrapped>
        <LinksPanel client={client} docId={DOC} page={1} onFollow={vi.fn()} onOutline={vi.fn()} />
      </Wrapped>,
    );
    expect(container.querySelector('.m-links-panel')).toBeNull();
  });

  describe('each link’s outline (the owner’s item 5.5, ADR-0212)', () => {
    /** The select and the colour input of the row at `at`, by the attributes the panel gives them. */
    const controls = (container: HTMLElement, at: number): { select: HTMLSelectElement; colour: HTMLInputElement } => {
      const select = container.querySelector<HTMLSelectElement>(`select[data-links-outline="${String(at)}"]`);
      const colour = container.querySelector<HTMLInputElement>(`input[data-links-colour="${String(at)}"]`);
      if (select === null || colour === null) throw new Error(`row ${String(at)} has no outline controls`);
      return { select, colour };
    };

    it('SHOWS what the document has: the outline chosen and the colour it gives, or the default blue where it gives none', async () => {
      const { client } = clientAnswering([INTERNAL, EXTERNAL]);
      const { container } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
        </Wrapped>,
      );
      await settle();
      expect(controls(container, 0).select.value).toBe('thin');
      expect(controls(container, 0).colour.value).toBe('#0066cc');
      expect(controls(container, 1).select.value).toBe('dashed');
      expect(controls(container, 1).colour.value).toBe('#ff0000');
    });

    it('CHOOSING an outline sends exactly that command: this page, this POSITION, the version the list was read at', async () => {
      const send = vi.fn();
      const { client } = clientAnswering([INTERNAL, EXTERNAL]);
      const { container } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={3} onFollow={vi.fn()} onOutline={send} />
        </Wrapped>,
      );
      await settle();
      await act(async () => {
        const { select } = controls(container, 1);
        select.value = 'thick';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await Promise.resolve();
      });
      // THE SECOND ROW, not the first: a panel that sent a constant position would pass with one link.
      expect(send).toHaveBeenCalledExactlyOnceWith({
        kind: 'setLinkOutline',
        page: 3,
        index: 1,
        outline: 'thick',
        version: asDocVersion(1),
      });
    });

    it('CHOOSING a colour sends the colour alone, as the contract’s three numbers', async () => {
      const send = vi.fn();
      const { client } = clientAnswering([INTERNAL]);
      const { container } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={send} />
        </Wrapped>,
      );
      await settle();
      // `fireEvent.change`, not a hand-dispatched event: React reads an input's value through a tracker that a plain
      // assignment bypasses, so only the library's setter produces the change React hears.
      fireEvent.change(controls(container, 0).colour, { target: { value: '#00ff00' } });
      expect(send).toHaveBeenCalledExactlyOnceWith({
        kind: 'setLinkOutline',
        page: 0,
        index: 0,
        colour: [0, 1, 0],
        version: asDocVersion(1),
      });
    });

    it('AN OUTLINE THE DOCUMENT BROUGHT is shown as it is and is not one to choose, so it is never silently replaced', async () => {
      const { client } = clientAnswering([{ ...INTERNAL, outline: 'other' }]);
      const { container } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
        </Wrapped>,
      );
      await settle();
      const { select } = controls(container, 0);
      expect(select.value).toBe('other');
      expect([...select.options].map((option) => option.value)).toStrictEqual(['other', 'none', 'thin', 'thick', 'dashed']);
    });

    it('CONTROL: a row with an outline the document chose is not offered `other`, so the extra option is what the state decides', async () => {
      const { client } = clientAnswering([INTERNAL]);
      const { container } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} onFollow={vi.fn()} onOutline={vi.fn()} />
        </Wrapped>,
      );
      await settle();
      expect([...controls(container, 0).select.options].map((option) => option.value)).toStrictEqual(['none', 'thin', 'thick', 'dashed']);
    });

    it('reads the page’s links AGAIN when the document’s version moves, so a change just made is what the row shows', async () => {
      const { client, asked } = clientAnswering([INTERNAL]);
      const { rerender } = render(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} version={asDocVersion(1)} onFollow={vi.fn()} onOutline={vi.fn()} />
        </Wrapped>,
      );
      await settle();
      rerender(
        <Wrapped>
          <LinksPanel client={client} docId={DOC} page={0} version={asDocVersion(2)} onFollow={vi.fn()} onOutline={vi.fn()} />
        </Wrapped>,
      );
      await settle();
      expect(asked).toHaveLength(2);
    });
  });
});

/**
 * WHERE AN ADDRESS MAY BREAK (the owner's E1: "https://ememn" / "don.com"): after a `/` or a `.`. CONTROL: the pieces
 * joined are the address, so nothing else changed.
 */
describe('addressPieces', () => {
  it('breaks after each slash and full stop, and changes nothing else', () => {
    const pieces = addressPieces('https://ememndon.com/annual/report.pdf');
    expect(pieces).toStrictEqual(['https://', 'ememndon.', 'com/', 'annual/', 'report.', 'pdf']);
    expect(pieces.join('')).toBe('https://ememndon.com/annual/report.pdf');
  });
});
