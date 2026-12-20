import { describe, expect, it } from 'vitest';

import { readerOf } from './readerOf.js';

/** What the test's renders hold, which a leak keeps and a collection frees. */
class Render {
  readonly held = new Array<number>(1000).fill(1);
}

/**
 * The collector, asked of the Node this test runs in. By name and not by import: this package is typed for a window, where
 * neither module exists, and it is the test that needs them and nothing it ships.
 */
const collect = ((): (() => void) => {
  const { getBuiltinModule } = Reflect.get(globalThis, 'process') as { readonly getBuiltinModule: (name: string) => unknown };
  (getBuiltinModule('node:v8') as { readonly setFlagsFromString: (flags: string) => void }).setFlagsFromString('--expose_gc');
  return (getBuiltinModule('node:vm') as { readonly runInNewContext: (code: string) => unknown }).runInNewContext('gc') as () => void;
})();

/** Every component's source, by its path. */
const SOURCES: Readonly<Record<string, string>> = import.meta.glob('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

/**
 * Twenty renders of a component holding two remembered functions that change in turn, as two with different
 * dependencies do, and how many of the renders are alive afterwards. The second is written as a component writes one, so
 * it keeps the render it was written in; `reader` makes the first.
 */
async function rendersKept(reader: (value: number, scope: () => unknown) => () => number): Promise<number> {
  const seen: WeakRef<Render>[] = [];
  let read: () => number = () => 0;
  let act: () => unknown = () => undefined;
  for (let turn = 0; turn < 20; turn += 1) {
    const render = new Render();
    seen.push(new WeakRef(render));
    // THE RENDER'S SCOPE, which every function written in it keeps: the render, and both functions as it ends with them.
    const own: { read: () => number; act: () => unknown } = { read, act };
    const scope = (): unknown => [render, own];
    if (turn % 2 === 0) own.read = reader(turn, scope);
    else own.act = scope;
    ({ read, act } = own);
  }
  await new Promise((resolve) => setTimeout(resolve, 10));
  collect();
  const alive = seen.filter((each) => each.deref() !== undefined).length;
  // BOTH FUNCTIONS ARE STILL HELD here, as a component's current ones are, so nothing is freed by their going.
  expect([typeof read, typeof act]).toStrictEqual(['function', 'function']);
  return alive;
}

describe('readerOf', () => {
  it('answers the value it was made with', () => {
    expect(readerOf('a')()).toBe('a');
  });

  it('keeps no render, so two functions that change in turn do not keep every render before them', async () => {
    expect(await rendersKept((value) => readerOf(value))).toBeLessThan(3);
  });

  it('CONTROL: the same two with the reader written in the render keep all of them', async () => {
    expect(
      // HOLDING THE SCOPE, as a function written in a render holds that render's.
      await rendersKept((value, scope) => Object.assign(() => value, { scope })),
    ).toBeGreaterThan(15);
  });

  it('no component writes a reader of a value the old way', () => {
    const files = Object.entries(SOURCES).filter(([path]) => !path.includes('.test.') && !path.endsWith('/readerOf.ts'));
    const found = files.flatMap(([path, source]) => [...source.matchAll(/useCallback\(\s*\(\) => (\w+),\s*\[\1\]\)/gu)].map((match) => `${path}: ${match[0]}`));
    // THE SCAN SAW THE TREE, and its pattern finds the form it names.
    expect(files.length).toBeGreaterThan(100);
    expect(/useCallback\(\s*\(\) => (\w+),\s*\[\1\]\)/u.test('useCallback(() => toolId, [toolId])')).toBe(true);
    expect(found).toStrictEqual([]);
  });
});
