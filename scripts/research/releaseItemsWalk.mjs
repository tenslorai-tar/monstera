// @ts-check
/**
 * The steps of the owner's list of 2026-12-19 by themselves (`releaseItems.mjs`), for trying a feature in the running app
 * while it is built. The full walk runs the same steps, and only the full walk is a release's evidence.
 *
 *   node scripts/research/releaseItemsWalk.mjs [item …]
 */
import { startWalk } from './liveWalk.mjs';
import { RELEASE_ITEMS } from './releaseItems.mjs';

const named = process.argv.slice(2);
const unknown = named.filter((name) => !Object.hasOwn(RELEASE_ITEMS, name));
if (unknown.length > 0) throw new Error(`no such item: ${unknown.join(', ')}. The items are ${Object.keys(RELEASE_ITEMS).join(', ')}.`);

const walk = await startWalk('release-items');
for (const [name, run] of Object.entries(RELEASE_ITEMS)) if (named.length === 0 || named.includes(name)) await run(walk);
await walk.finish();
