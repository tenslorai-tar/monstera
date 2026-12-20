import { type MarkedStatement, markedStatements } from './textOperators.js';

/**
 * The words a page's content STATES beside the ones it shows, after some of the shown ones were taken away
 * ([ADR-0163](../../../docs/DECISIONS/0163-a-burn-in-also-takes-the-outline-the-tags-text-and-private-data.md)'s
 * correction of 2026-12-20).
 *
 * A marked sequence may say inline what its text is (`/ActualText`), describe it (`/Alt`) or spell it out (`/E`), and
 * every reader gives a person those words instead of the glyphs. MuPDF's redaction takes the glyphs under a mark and
 * leaves what is said about them as it was (`pdf_filter_BDC`, `pdf-op-filter.c` 1.28.0: only a sequence with an `/MCID`
 * has its strings looked at). So a line redacted in part kept the removed words, to be found, copied and read aloud.
 *
 * ## Which sequences changed is READ, not guessed
 *
 * The content is read before the burn-in and after it. A sequence that says the same thing and shows the same codes as
 * one did before lost nothing, and is left. Any other is changed: what it says is cut to the characters still shown
 * where that is exact, and dropped where it is not.
 */

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

/** A sequence by what it says and what it shows. */
const identity = (statement: MarkedStatement): string =>
  `${statement.said.map(({ key, value }) => `${key}=${hex(value)}`).join(' ')} shows ${hex(statement.codes)}`;

/** What the sequences of some content said and showed, for {@link statementsHeldTo} to compare with. */
export interface StatementsBefore {
  readonly identities: ReadonlySet<string>;
  /** For each `/ActualText` shown by a two-byte code a character, the one character each code always stood for. */
  readonly characters: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

/** Reads the statements of every stream a page draws. */
export function statementsOf(contents: readonly Uint8Array[]): StatementsBefore {
  const identities = new Set<string>();
  const characters = new Map<string, Map<string, string>>();
  const unclear = new Set<string>();
  for (const content of contents) {
    for (const statement of markedStatements(content)) {
      identities.add(identity(statement));
      const { actualText, codes } = statement;
      if (actualText === undefined || codes.length !== actualText.length * 2) continue;
      const each = characters.get(actualText) ?? new Map<string, string>();
      characters.set(actualText, each);
      for (let at = 0; at < actualText.length; at += 1) {
        const code = hex(codes.subarray(at * 2, at * 2 + 2));
        const character = actualText.charAt(at);
        // ONE CHARACTER A CODE, or a code left on the page would not say which of two it is.
        if ((each.get(code) ?? character) !== character) unclear.add(actualText);
        each.set(code, character);
      }
    }
  }
  for (const text of unclear) characters.delete(text);
  return { identities, characters };
}

/**
 * `content` with every changed statement cut to what it still shows, or dropped; `undefined` where none changed.
 *
 * @param before what the page's streams said and showed before the burn-in
 */
export function statementsHeldTo(content: Uint8Array, before: StatementsBefore): Uint8Array | undefined {
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const statement of markedStatements(content)) {
    if (before.identities.has(identity(statement))) continue;
    const left = statement.actualText === undefined ? undefined : shownOf(statement, before.characters.get(statement.actualText));
    for (const { key, start, end } of statement.said) {
      parts.push(content.subarray(at, start));
      if (key === 'ActualText' && left !== undefined) parts.push(Buffer.from(`/ActualText <FEFF${hex(utf16(left))}>`, 'latin1'));
      at = end;
    }
  }
  if (at === 0) return undefined;
  parts.push(content.subarray(at));
  return Uint8Array.from(Buffer.concat(parts));
}

/** The characters `statement` still shows, by the code each was shown by, or `undefined` where that is not known. */
function shownOf(statement: MarkedStatement, characters: ReadonlyMap<string, string> | undefined): string | undefined {
  if (characters === undefined || statement.codes.length % 2 !== 0) return undefined;
  let text = '';
  for (let at = 0; at < statement.codes.length; at += 2) {
    const character = characters.get(hex(statement.codes.subarray(at, at + 2)));
    if (character === undefined) return undefined;
    text += character;
  }
  return text;
}

function utf16(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length * 2);
  for (let at = 0; at < text.length; at += 1) {
    bytes[at * 2] = text.charCodeAt(at) >> 8;
    bytes[at * 2 + 1] = text.charCodeAt(at) & 0xff;
  }
  return bytes;
}
