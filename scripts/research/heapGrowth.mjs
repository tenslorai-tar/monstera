// @ts-check
/**
 * What a window's heap holds at one moment and did not hold at an earlier one: two `.heapsnapshot` files of one window
 * (`repeatMemoryWalk.mjs --snapshots`), their objects grouped by kind and name, the groups that grew, and for the
 * largest of them the chain that keeps one of the NEW objects alive, read from the object up to the garbage collector's
 * roots. A snapshot's object ids are the same object's in both files, which is what says *new*.
 *
 * Usage: node scripts/research/heapGrowth.mjs <earlier> <later> [how many groups]
 */
import { readFileSync } from 'node:fs';

const [earlier, later, many = '12'] = process.argv.slice(2);
if (earlier === undefined || later === undefined) throw new Error('two snapshot files are needed');

/** @param {string} path */
function load(path) {
  const { snapshot, nodes, edges, strings } = JSON.parse(readFileSync(path, 'utf8'));
  const fields = snapshot.meta.node_fields;
  const width = fields.length;
  const at = {
    type: fields.indexOf('type'),
    name: fields.indexOf('name'),
    id: fields.indexOf('id'),
    self_size: fields.indexOf('self_size'),
    edge_count: fields.indexOf('edge_count'),
  };
  const types = snapshot.meta.node_types[0];
  const edgeFields = snapshot.meta.edge_fields.length;
  const edgeTypes = snapshot.meta.edge_types[0];
  return { nodes, edges, strings, width, at, types, edgeFields, edgeTypes, count: nodes.length / width };
}
const before = load(earlier);
const after = load(later);

/** @param {ReturnType<typeof load>} heap @param {number} index */
const nameOf = (heap, index) => {
  const base = index * heap.width;
  const type = heap.types[heap.nodes[base + heap.at.type]];
  const name = String(heap.strings[heap.nodes[base + heap.at.name]]);
  return type === 'string' || type === 'concatenated string' || type === 'sliced string' ? `(string)` : `${type} ${name.slice(0, 70)}`;
};

/** @type {Set<number>} */
const old = new Set();
for (let index = 0; index < before.count; index += 1) old.add(before.nodes[index * before.width + before.at.id]);

/** @type {Map<string, { count: number, bytes: number, sample: number[] }>} */
const grown = new Map();
for (let index = 0; index < after.count; index += 1) {
  const base = index * after.width;
  if (old.has(after.nodes[base + after.at.id])) continue;
  const name = nameOf(after, index);
  const group = grown.get(name) ?? { count: 0, bytes: 0, sample: [] };
  group.count += 1;
  group.bytes += after.nodes[base + after.at.self_size];
  if (group.sample.length < 3) group.sample.push(index);
  grown.set(name, group);
}

// WHO HOLDS EACH OBJECT, by the first strong edge met from the roots breadth first, so a chain is a shortest one.
const keeper = new Int32Array(after.count).fill(-1);
/** @type {string[]} */
const through = new Array(after.count);
const firstEdge = new Int32Array(after.count + 1);
for (let index = 0, edge = 0; index < after.count; index += 1) {
  firstEdge[index] = edge;
  edge += after.nodes[index * after.width + after.at.edge_count];
  firstEdge[index + 1] = edge;
}
const queue = [0];
keeper[0] = 0;
// THE QUEUE GROWS AS IT IS WALKED, which an array's own iterator follows.
for (const index of queue) {
  for (let edge = firstEdge[index] ?? 0; edge < (firstEdge[index + 1] ?? 0); edge += 1) {
    const base = edge * after.edgeFields;
    const type = after.edgeTypes[after.edges[base]];
    if (type === 'weak') continue;
    const to = after.edges[base + 2] / after.width;
    if (keeper[to] !== -1) continue;
    keeper[to] = index;
    through[to] = type === 'element' || type === 'hidden' ? `[${String(after.edges[base + 1])}]` : `.${String(after.strings[after.edges[base + 1]])}`;
    queue.push(to);
  }
}

// SCOPES KEPT, by the function they belong to: a component whose scope is here many times is one whose old renders are
// kept by its own functions (`packages/ui/src/readerOf.ts`), which no group above names.
/** @param {ReturnType<typeof load>} heap */
const scopes = (heap) => {
  /** @type {Map<string, number>} */
  const kept = new Map();
  for (let index = 0; index < heap.count; index += 1) {
    const name = String(heap.strings[heap.nodes[index * heap.width + heap.at.name]]);
    if (name.startsWith('system / Context / scope')) kept.set(name, (kept.get(name) ?? 0) + 1);
  }
  return kept;
};
const [scopesBefore, scopesAfter] = [scopes(before), scopes(after)];
console.log('scopes that grew, the size of the largest of each:');
/** @type {Map<string, number>} */
const largest = new Map();
for (let index = 0; index < after.count; index += 1) {
  const base = index * after.width;
  const name = String(after.strings[after.nodes[base + after.at.name]]);
  if (scopesAfter.has(name)) largest.set(name, Math.max(largest.get(name) ?? 0, after.nodes[base + after.at.self_size]));
}
for (const [name, count] of [...scopesAfter].filter(([name, count]) => count > (scopesBefore.get(name) ?? 0)).sort(([a, x], [b, y]) => (largest.get(b) ?? 0) * y - (largest.get(a) ?? 0) * x).slice(0, 8)) {
  console.log(`  ${name}: ${String(scopesBefore.get(name) ?? 0)} then ${String(count)}, ${String(largest.get(name))} bytes`);
}

const total = [...grown.values()].reduce((sum, each) => sum + each.bytes, 0);
console.log(`${String(after.count)} objects, ${(total / 1024 / 1024).toFixed(1)} MB of them new`);
for (const [name, { count, bytes, sample }] of [...grown].sort(([, a], [, b]) => b.bytes - a.bytes).slice(0, Number(many))) {
  console.log(`\n${(bytes / 1024).toFixed(0)} KB in ${String(count)} new ${name}`);
  const chain = [];
  let index = sample.at(-1) ?? 0;
  for (let step = 0; step < 22 && index !== 0; step += 1) {
    chain.push(`${through[index] ?? '?'} of ${nameOf(after, keeper[index] ?? 0)}`);
    index = keeper[index] ?? 0;
  }
  console.log(`  kept by ${chain.join('\n          ')}`);
}
