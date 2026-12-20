// @ts-check
/**
 * `kernelLoad.proof.mjs`' child: prints whether a package is in this process's module cache after the kernel's barrel is
 * imported, after a Latin line is asked about, and after a Hebrew letter is. A process of its own, so nothing else loaded it.
 *
 *   node scripts/lib/loadedOnNeed.mjs <kernel dist> <package>
 */
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const [dist = '', name = ''] = process.argv.slice(2);
const { cache } = createRequire(import.meta.url);
const seen = () => (Object.keys(cache).some((path) => path.includes(`${sep}node_modules${sep}${name}${sep}`)) ? 'loaded' : 'absent');
/** @param {string} file */
const imported = (file) => import(pathToFileURL(join(dist, file)).href);

await imported('index.js');
const said = [seen()];
const { hasRightToLeftLetter } = await imported('bidiOrder.js');
hasRightToLeftLetter('Latin 12');
said.push(seen());
hasRightToLeftLetter(String.fromCodePoint(0x5d0));
said.push(seen());
process.stdout.write(`${said.join(' ')}\n`);
