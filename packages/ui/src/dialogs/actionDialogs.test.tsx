// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import AboutBody from './AboutBody.js';
import AiSetupBody from './AiSetupBody.js';
import ComponentsBody from './ComponentsBody.js';
import CloseUnsavedBody from './CloseUnsavedBody.js';
import CloudViewOnlyBody from './CloudViewOnlyBody.js';
import DocusignSendBody from './DocusignSendBody.js';
import DonateBody from './DonateBody.js';
import OpenFromUrlBody from './OpenFromUrlBody.js';
import ReimportExternalEditBody from './ReimportExternalEditBody.js';
import SecurityUpdateBody from './SecurityUpdateBody.js';
import SignatureBreakBody from './SignatureBreakBody.js';
import PendingRedactionsBody from './PendingRedactionsBody.js';
import { PENDING_REDACTION_OCCASIONS } from './pendingRedactions.js';
import ApplyRedactionsBody from './ApplyRedactionsBody.js';
import BatesNumberBody from './BatesNumberBody.js';
import DocumentPasswordBody from './DocumentPasswordBody.js';
import FlatFieldsBody from './FlatFieldsBody.js';
import HeaderFooterBody from './HeaderFooterBody.js';
import { InDialog } from './inDialog.js';
import PageTransitionBody from './PageTransitionBody.js';
import RateUsBody from './RateUsBody.js';
import ProtectDocumentBody from './ProtectDocumentBody.js';
import RedactMatchesBody from './RedactMatchesBody.js';
import SanitizeDocumentBody from './SanitizeDocumentBody.js';
import WatermarkPagesBody from './WatermarkPagesBody.js';

/**
 * The dialogs of group 2 in the dialog pattern (2026-10-02) whose own behaviour has no body test: each draws its
 * questions as rows and ends in the footer — Cancel first, its one primary action last. What each answers is unchanged
 * code, proven by its command's cases; this proves the shape every one of them now shares.
 */

const PAGES = [2] as const;
const ignore = (): void => undefined;

const BODIES: readonly { readonly name: string; readonly body: ReactNode; readonly firstRow: string | null }[] = [
  { name: 'Watermark', body: <WatermarkPagesBody pages={PAGES} resolve={ignore} update={ignore} />, firstRow: 'Watermark with' },
  { name: 'Header and footer', body: <HeaderFooterBody pages={PAGES} resolve={ignore} update={ignore} />, firstRow: 'Header' },
  { name: 'Bates numbers', body: <BatesNumberBody pages={PAGES} resolve={ignore} update={ignore} />, firstRow: 'Prefix' },
  { name: 'Page transition', body: <PageTransitionBody pages={PAGES} resolve={ignore} update={ignore} />, firstRow: 'Transition' },
  { name: 'Sanitize', body: <SanitizeDocumentBody resolve={ignore} update={ignore} />, firstRow: '' },
  { name: 'Protect', body: <ProtectDocumentBody resolve={ignore} update={ignore} />, firstRow: '' },
  // ITS FIRST ROW IS THE COVER: the *Apply to* row is gone (the owner, 2026-11-10).
  {
    name: 'Apply redactions',
    body: <ApplyRedactionsBody counted={{ marks: 5, pages: 3 }} resolve={ignore} update={ignore} />,
    firstRow: 'Leave behind',
  },
  { name: 'Mark matches', body: <RedactMatchesBody page={0} resolve={ignore} update={ignore} />, firstRow: '' },
  {
    name: 'Document password',
    body: <DocumentPasswordBody name="a.pdf" retry={false} resolve={ignore} update={ignore} />,
    firstRow: 'Password',
  },
  {
    name: 'Fields from lines',
    body: (
      <FlatFieldsBody
        alreadyFields={0}
        all={false}
        candidates={[{ key: '0:0', page: 1, name: 'name', label: 'Name', kind: 'text' }]}
        fields={0}
        pageCount={1}
        truncated={false}
        resolve={ignore}
        update={ignore}
      />
    ),
    // A LIST TO CONFIRM, not questions: no row, and the footer all the same.
    firstRow: null,
  },
];

/** Group 3: the shared text forms and the dialogs whose answers are buttons. Same shape, same assertion. */
const GROUP_3: readonly { readonly name: string; readonly body: ReactNode; readonly firstRow: string | null }[] = [
  { name: 'Open from a URL', body: <OpenFromUrlBody resolve={ignore} update={ignore} />, firstRow: '' },
  { name: 'Send to DocuSign', body: <DocusignSendBody resolve={ignore} update={ignore} />, firstRow: 'Email subject' },
  { name: 'Close with changes', body: <CloseUnsavedBody name="a.pdf" resolve={ignore} update={ignore} />, firstRow: null },
  { name: 'Re-import an edit', body: <ReimportExternalEditBody page={0} resolve={ignore} update={ignore} />, firstRow: null },
  { name: 'Signature will break', body: <SignatureBreakBody signatures={1} resolve={ignore} update={ignore} />, firstRow: null },
  {
    name: 'Redactions not applied',
    body: <PendingRedactionsBody count={2} occasion="save" resolve={ignore} update={ignore} />,
    firstRow: null,
  },
  {
    name: 'View only',
    body: <CloudViewOnlyBody provider="onedrive" moment="opened" resolve={ignore} update={ignore} />,
    firstRow: null,
  },
];

afterEach(() => {
  cleanup();
});

describe('the text forms and button dialogs in the dialog pattern', () => {
  for (const { name, body, firstRow } of GROUP_3) {
    it(`${name}: ends in the footer — Cancel first, its primary action last`, () => {
      render(<InDialog>{body}</InDialog>);
      const rows = [...document.querySelectorAll('.m-dialog-row .m-dialog-row__label')].map((label) => label.textContent);
      if (firstRow !== null) expect(rows.length).toBeGreaterThan(0);
      if (firstRow !== null && firstRow !== '') expect(rows[0]).toBe(firstRow);
      const buttons = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
      expect(buttons[0]?.textContent).toBe('Cancel');
      expect(buttons.at(-1)?.classList.contains('m-button--primary')).toBe(true);
    });
  }

  it('Close with changes: Cancel, Don’t save, Save — its own Cancel is gone, and the popup’s close answers cancel', () => {
    render(<InDialog><CloseUnsavedBody name="a.pdf" resolve={ignore} update={ignore} /></InDialog>);
    const buttons = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
    expect(buttons.map((button) => button.textContent)).toStrictEqual(['Cancel', 'Don’t save', 'Save']);
  });

  it('Redactions not applied: the owner’s sentence with the count, and Cancel, the action without applying, Apply', () => {
    // ONE ROW PER OCCASION, so a middle label copied from Save onto Close — the label that needs the question read to
    // be safe — fails by name.
    const middle: Record<string, string> = {
      save: 'Save without applying',
      close: 'Close without applying',
      export: 'Export without applying',
      print: 'Print without applying',
      send: 'Send without applying',
    };
    for (const occasion of PENDING_REDACTION_OCCASIONS) {
      cleanup();
      const answers: unknown[] = [];
      render(
        <InDialog>
          <PendingRedactionsBody
            count={3}
            occasion={occasion}
            resolve={(answer) => answers.push(answer)}
            update={ignore}
          />
        </InDialog>,
      );
      expect(document.body.textContent).toContain(
        '3 parts of this document are marked for redaction, but they have not been removed yet.',
      );
      const buttons = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
      expect(buttons.map((button) => button.textContent)).toStrictEqual(['Cancel', middle[occasion], 'Apply']);
      // EACH BUTTON ANSWERS WHAT IT SAYS — the two that go ahead are not interchangeable.
      buttons[1]?.click();
      buttons[2]?.click();
      expect(answers).toStrictEqual(['without', 'apply']);
    }
    cleanup();
    render(<InDialog><PendingRedactionsBody count={1} occasion="save" resolve={ignore} update={ignore} /></InDialog>);
    expect(document.body.textContent).toContain(
      'One part of this document is marked for redaction, but it has not been removed yet.',
    );
  });

  it('a notice whose own button IS its dismissal draws no Cancel beside it — and CONTROL: one without does', () => {
    render(<InDialog><SecurityUpdateBody version="1.2.3.0" resolve={ignore} update={ignore} /></InDialog>);
    const notice = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
    expect(notice.map((button) => button.textContent)).toStrictEqual(['I understand', 'Open Microsoft Store']);
    cleanup();
    render(<InDialog><DonateBody resolve={ignore} update={ignore} /></InDialog>);
    const donate = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
    expect(donate.map((button) => button.textContent)).toStrictEqual(['Donate Later', 'Donate Now']);
    cleanup();
    render(<InDialog><RateUsBody resolve={ignore} update={ignore} /></InDialog>);
    const rate = [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])];
    expect(rate.map((button) => button.textContent)).toStrictEqual(['Not Now', 'Go to Microsoft Store']);
  });

  it('Donate and Rate Us say the owner’s words (2026-10-08): the body, then the line that names the primary button', () => {
    render(<InDialog><DonateBody resolve={ignore} update={ignore} /></InDialog>);
    expect(document.body.textContent).toContain('we are committed to keeping it free and available to everyone');
    expect(document.body.textContent).toContain('recurring monthly donation to provide ongoing support.');
    expect(document.body.textContent).toContain('Click Donate Now to visit our donation page.');
    // CONTROL: the words that read as legal rules are gone, so the sentence above is the replacement and not an addition.
    expect(document.body.textContent).not.toMatch(/AGPL|licence|payment details/u);
    cleanup();
    render(<InDialog><RateUsBody resolve={ignore} update={ignore} /></InDialog>);
    expect(document.body.textContent).toContain('we would appreciate your feedback');
    expect(document.body.textContent).toContain('Click Go to Microsoft Store to leave a rating or review.');
    // THE TITLE IS THE THANK-YOU, so the body does not say it a second time.
    expect(document.body.textContent).not.toContain('Thank you for choosing Monstera.');
  });

  it('each answer resolves with its own word: later for the soft button, open for the primary', () => {
    const answers: string[] = [];
    render(<InDialog><RateUsBody resolve={(answer) => answers.push(answer)} update={ignore} /></InDialog>);
    fireEvent.click(screen.getByRole('button', { name: 'Not Now' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Microsoft Store' }));
    expect(answers).toStrictEqual(['later', 'open']);
  });
});

describe('the footers the owner chose for three dialogs (2026-10-02)', () => {
  const footer = (): (string | null)[] =>
    [...(document.querySelector('.m-dialog-footer')?.querySelectorAll('button') ?? [])].map((button) => button.textContent);

  it('Set up AI: Skip is the only dismissal — no Cancel beside it', () => {
    render(<InDialog><AiSetupBody secretsAvailable resolve={ignore} update={ignore} /></InDialog>);
    expect(footer()).toStrictEqual(['Skip', 'Check and save']);
  });

  it('About: Close first, then its two buttons, in the footer', () => {
    render(
      <InDialog>
        <AboutBody version="1.2.3.0" installChannel="store" resolve={ignore} update={ignore} />
      </InDialog>,
    );
    expect(footer()).toStrictEqual(['Close', 'Source code', 'Third-party licences']);
  });

  // ADR-0236 and its correction: About says what Monstera is and no line mentions updates. The body takes no update
  // status at all, so the run that asked is App.test's case; here the lines are read whole, and the two that must be
  // there are the control that the query sees the dialog's lines.
  it('About: says what Monstera is, and no line mentions updates', () => {
    render(
      <InDialog>
        <AboutBody version="1.2.3.0" installChannel="store" resolve={ignore} update={ignore} />
      </InDialog>,
    );
    const lines = [...document.querySelectorAll('.m-about__line')].map((line) => line.textContent);
    // ONE LINE about what Monstera is (the owner's C1, ADR-0236's correction of 2026-10-15), then the licence.
    expect(lines.slice(0, 2)).toStrictEqual([
      'Monstera is a PDF editor for Windows.',
      'Monstera is free software under the GNU Affero General Public License, version 3 or later. You can read and build its source code.',
    ]);
    expect(lines.filter((line) => line.includes('stay on your computer'))).toStrictEqual([]);
    expect(lines.filter((line) => /update|monsterapdf/iu.test(line))).toStrictEqual([]);
  });

  it('Components: a report — Close first, then Verify files', () => {
    render(<InDialog><ComponentsBody components={[]} verified={false} resolve={ignore} update={ignore} /></InDialog>);
    expect(footer()).toStrictEqual(['Close', 'Verify files']);
  });
});

describe('the action dialogs in the dialog pattern', () => {
  for (const { name, body, firstRow } of BODIES) {
    it(`${name}: questions are rows, and it ends in the footer — Cancel first, its primary action last`, () => {
      render(<InDialog>{body}</InDialog>);
      const rows = [...document.querySelectorAll('.m-dialog-row .m-dialog-row__label')].map((label) => label.textContent);
      if (firstRow !== null) expect(rows.length).toBeGreaterThan(0);
      // WHERE A FIRST ROW IS NAMED, it is that one: the conversion kept the dialog's own first question first.
      if (firstRow !== null && firstRow !== '') expect(rows[0]).toBe(firstRow);
      const footer = document.querySelector('.m-dialog-footer');
      expect(footer).not.toBeNull();
      const buttons = [...(footer?.querySelectorAll('button') ?? [])];
      expect(buttons[0]?.textContent).toBe('Cancel');
      expect(buttons.at(-1)?.classList.contains('m-button--primary')).toBe(true);
    });
  }
});

describe('Apply redactions removes the bookmarks unless the person keeps those on untouched pages (ADR-0163, 2026-11-06)', () => {
  it('says the bookmarks go unless the box is ticked, and offers the title and the bookmarks, both off', () => {
    render(<InDialog><ApplyRedactionsBody counted={{ marks: 1, pages: 1 }} resolve={ignore} update={ignore} /></InDialog>);
    expect(document.body.textContent).toContain('and so are bookmarks unless you tick the box to keep some.');
    expect(document.body.textContent).toContain('Bookmarks on redacted pages are always removed.');
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toStrictEqual(['Keep the document’s title', 'Keep bookmarks on pages that aren’t redacted']);
    // OFF, both: removal is the side that cannot leak.
    expect(boxes.map((box) => box.checked)).toStrictEqual([false, false]);
  });

  it('the bookmarks box answers keepBookmarks, and only it: ticked, true with the title still false', () => {
    const answers: unknown[] = [];
    render(
      <InDialog>
        <ApplyRedactionsBody counted={{ marks: 1, pages: 1 }} resolve={(answer) => answers.push(answer)} update={ignore} />
      </InDialog>,
    );
    const bookmarks =document.querySelector<HTMLInputElement>('input[data-redact-keep-bookmarks]');
    if (bookmarks === null) throw new Error('no bookmarks box');
    fireEvent.click(bookmarks);
    const apply = [...document.querySelectorAll<HTMLButtonElement>('.m-dialog-footer button')].at(-1);
    if (apply === undefined) throw new Error('no Apply button');
    fireEvent.click(apply);
    expect(answers).toStrictEqual([{ cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: true }]);
  });

  it('CONTROL: untouched, it answers keepBookmarks false', () => {
    const answers: unknown[] = [];
    render(
      <InDialog>
        <ApplyRedactionsBody counted={{ marks: 1, pages: 1 }} resolve={(answer) => answers.push(answer)} update={ignore} />
      </InDialog>,
    );
    const apply = [...document.querySelectorAll<HTMLButtonElement>('.m-dialog-footer button')].at(-1);
    if (apply === undefined) throw new Error('no Apply button');
    fireEvent.click(apply);
    expect(answers).toStrictEqual([{ cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false }]);
  });
});

describe('Apply redactions removes every mark and says how many (the owner, 2026-11-10)', () => {
  it('says the count of marks and pages, and offers no page scope', () => {
    render(<InDialog><ApplyRedactionsBody counted={{ marks: 5, pages: 3 }} resolve={ignore} update={ignore} /></InDialog>);
    expect(document.querySelector('[data-redact-count]')?.textContent).toBe('5 marks on 3 pages will be removed.');
    expect(document.querySelector('[data-redact-scope]')).toBeNull();
    expect(document.body.textContent).not.toContain('Apply to');
  });

  it('says one mark on one page in the singular', () => {
    render(<InDialog><ApplyRedactionsBody counted={{ marks: 1, pages: 1 }} resolve={ignore} update={ignore} /></InDialog>);
    expect(document.querySelector('[data-redact-count]')?.textContent).toBe('1 mark on 1 page will be removed.');
  });

  it('CONTROL: where main refused the count, it claims no number and still asks', () => {
    render(<InDialog><ApplyRedactionsBody resolve={ignore} update={ignore} /></InDialog>);
    expect(document.querySelector('[data-redact-count]')).toBeNull();
    expect(document.querySelector('.m-dialog-footer button.m-button--primary')).not.toBeNull();
  });
});
