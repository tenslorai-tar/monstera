/**
 * The ONE ASSEMBLER of a font this build writes: tables in, an `sfnt` file out, its checksums made.
 *
 * In a module of its own because it loads nothing: `main`'s recognition layer carries a font made here, and the module
 * that subsets a font loads HarfBuzz, which stays in a host (ADR-0301 Decision 7).
 */

/**
 * `font` with each named table replaced by its data, added where it has none, or REMOVED where the data is `null` —
 * the one every font is written through.
 *
 * @throws where a table runs past the font's end or the font has no `head` table
 */
export function withTables(font: Uint8Array, edits: ReadonlyMap<string, Uint8Array | null>): Uint8Array {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const count = view.getUint16(4);
  const tables: { tag: string; data: Uint8Array }[] = [];
  for (let index = 0; index < count; index += 1) {
    const at = 12 + 16 * index;
    const tag = String.fromCharCode(font[at] ?? 0, font[at + 1] ?? 0, font[at + 2] ?? 0, font[at + 3] ?? 0);
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    if (offset + length > font.length) throw new Error(`the font's ${tag} table runs past its end`);
    if (!edits.has(tag)) tables.push({ tag, data: font.slice(offset, offset + length) });
  }
  const head = tables.find((table) => table.tag === 'head');
  if (head === undefined || head.data.length < 12) throw new Error('the font has no head table');
  head.data.fill(0, 8, 12);
  for (const [tag, data] of edits) if (data !== null) tables.push({ tag, data });
  tables.sort((left, right) => (left.tag < right.tag ? -1 : left.tag > right.tag ? 1 : 0));

  const directory = 12 + 16 * tables.length;
  const size = tables.reduce((total, table) => total + padded(table.data.length), directory);
  const out = new Uint8Array(size);
  const writer = new DataView(out.buffer);
  out.set(font.subarray(0, 4), 0);
  writer.setUint16(4, tables.length);
  // searchRange, entrySelector and rangeShift, from the table count as the specification defines them.
  const power = 2 ** Math.floor(Math.log2(tables.length));
  writer.setUint16(6, power * 16);
  writer.setUint16(8, Math.log2(power));
  writer.setUint16(10, tables.length * 16 - power * 16);
  let offset = directory;
  let headOffset = 0;
  tables.forEach((table, index) => {
    const at = 12 + 16 * index;
    for (let character = 0; character < 4; character += 1) out[at + character] = table.tag.charCodeAt(character);
    writer.setUint32(at + 4, checksum(table.data));
    writer.setUint32(at + 8, offset);
    writer.setUint32(at + 12, table.data.length);
    out.set(table.data, offset);
    if (table.tag === 'head') headOffset = offset;
    offset += padded(table.data.length);
  });
  writer.setUint32(headOffset + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

function padded(length: number): number {
  return (length + 3) & ~3;
}

function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 4) {
    const word = ((bytes[at] ?? 0) << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    sum = (sum + (word >>> 0)) >>> 0;
  }
  return sum;
}
