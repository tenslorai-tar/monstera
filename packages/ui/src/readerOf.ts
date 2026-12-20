/**
 * A function that answers `value`, and keeps `value` and NOTHING ELSE.
 *
 * ## Why it is not `useCallback(() => value, [value])`
 *
 * A function written inside a component keeps that render's whole scope, every function the render held among it, for as
 * long as it is kept itself. Two such functions that change at different moments then keep each other's older renders
 * alive: this one's scope holds the other's version of that moment, whose scope holds this one's version before it, and
 * so on back to the first. In `App`, whose scope is the command registry and everything it is built from, that was about
 * 1 MB of JavaScript heap for each document opened, marked and closed, never given back while a document was open
 * (measured 2026-12-20, `repeatMemoryWalk.mjs --snapshots` and `heapGrowth.mjs`).
 *
 * Written here, at module scope, the function has no render to keep. Made in a `useMemo`, it changes when the value does,
 * which is what the registry reads to ask `when` again.
 */
export function readerOf<T>(value: T): () => T {
  return () => value;
}
