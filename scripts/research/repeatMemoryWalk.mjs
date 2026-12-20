// @ts-check
/**
 * Whether REPEATED WORK raises the application's memory: one round of ordinary work on a document, opened and closed,
 * made again and again in one window, with every process's private memory read after each round's close.
 *
 * Why it exists: the full walk of 1.1.2616.0 read about 0.6 GB at its start and 3.7 GB eighty minutes later. The window
 * gives its renderer back after a minute with nothing open (ADR-0252), and a person who closes one document and opens
 * the next never leaves it that minute, so what a round keeps is kept for as long as they work.
 *
 * Each reading is the lowest of three samples a second apart, after the garbage collector has been run in the page and
 * in main, so a heap the next collection would give back is not read as kept. The renderer's JavaScript heap, its
 * documents and its nodes are read with it: memory that grows while those do not is not the page's own objects.
 *
 * Usage (Windows): node scripts/research/repeatMemoryWalk.mjs [--rounds 12] [--work open,mark,text,copy,tools]
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { expect } from '@playwright/test';

import { byRole, processTreeMemory } from '../lib/processMemory.mjs';
import { nothingInFlight, startWalk, writesDone, writesLanded } from './liveWalk.mjs';
import { editTextOpening } from './textWalkSteps.mjs';

/** @param {string} name @param {string} otherwise */
const option = (name, otherwise) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? otherwise : (process.argv[at + 1] ?? otherwise);
};
const ROUNDS = Number(option('rounds', '12'));
const WORK = option('work', 'open,mark,text,copy').split(',');
/** A reading every this many rounds, and after the first. */
const EVERY = Number(option('every', '1'));
/** `--snapshots 4,12`: the window's heap written after those rounds, for `heapGrowth.mjs` to compare. */
const SNAPSHOTS = option('snapshots', '').split(',').filter((each) => each !== '').map(Number);
/** `--same`: one file opened every round, so the start screen's recent documents never change. */
const SAME = process.argv.includes('--same');
/** `--keep`: one document stays open throughout, so the engine host is not stopped at each round's close. */
const KEEP = process.argv.includes('--keep');
/** `--work nothing`: no document is opened, the rounds are readings. */
const NOTHING = WORK.includes('nothing');

const walk = await startWalk('repeat-memory');
const { app, page, output, open, command, saveTo, step, finish } = walk;
const mainPid = app.process().pid;
if (mainPid === undefined) throw new Error('the application has no process id to read memory under');
const session = await page.context().newCDPSession(page);
await session.send('HeapProfiler.enable');

const MB = 1024 * 1024;

async function reading() {
  await session.send('HeapProfiler.collectGarbage');
  /** @type {{ totalMB: number, rolesMB: Record<string, number> } | null} */
  let lowest = null;
  for (let at = 0; at < 3; at += 1) {
    await page.waitForTimeout(1000);
    const processes = processTreeMemory(mainPid ?? 0);
    const totalMB = Math.round(processes.reduce((sum, each) => sum + each.privateBytes, 0) / MB);
    const rolesMB = Object.fromEntries(Object.entries(byRole(processes)).map(([role, bytes]) => [role, Math.round(bytes / MB)]));
    if (lowest === null || totalMB < lowest.totalMB) lowest = { totalMB, rolesMB };
  }
  if (lowest === null) throw new Error('no sample was taken');
  const heap = await session.send('Runtime.getHeapUsage');
  const counts = await session.send('Memory.getDOMCounters');
  const main = await app.evaluate(() => {
    const { heapUsed, external, arrayBuffers, rss } = process.memoryUsage();
    return { heapUsed, external, arrayBuffers, rss };
  });
  return {
    ...lowest,
    pageHeapMB: Math.round(heap.usedSize / MB),
    nodes: counts.nodes,
    listeners: counts.jsEventListeners,
    mainMB: Object.fromEntries(Object.entries(main).map(([name, bytes]) => [name, Math.round(bytes / MB)])),
  };
}

/** Writes the window's JavaScript heap to `path`, collected first. @param {string} path */
async function snapshot(path) {
  /** @type {string[]} */
  const chunks = [];
  const take = (/** @type {{ chunk: string }} */ { chunk }) => void chunks.push(chunk);
  session.on('HeapProfiler.addHeapSnapshotChunk', take);
  await session.send('HeapProfiler.collectGarbage');
  await session.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  session.off('HeapProfiler.addHeapSnapshotChunk', take);
  writeFileSync(path, chunks.join(''));
  console.log(`heap written: ${path}`);
}

/** A document of ten pages of words, made once. */
const made = await PDFDocument.create();
const font = await made.embedFont(StandardFonts.Helvetica);
for (let number = 1; number <= 10; number += 1) {
  const sheet = made.addPage([612, 792]);
  for (let line = 0; line < 30; line += 1) sheet.drawText(`Page ${String(number)}, line ${String(line + 1)}: the quick brown fox jumps over it.`, { font, size: 12, x: 60, y: 720 - line * 20 });
}
const bytes = await made.save();

/** One round's work by name, on the document on show. @type {Record<string, (round: number) => Promise<void>>} */
const works = {
  open: async () => {
    const list = page.locator('[data-document-layer="active"] .m-page-list');
    await list.click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('End');
    await page.waitForTimeout(1200);
    await page.keyboard.press('Home');
    await page.waitForTimeout(800);
  },
  mark: async () => {
    const before = await writesDone(page);
    await command('Rectangle');
    const box = await page.locator('canvas.m-page:visible').first().boundingBox();
    if (box === null) throw new Error('page 1 is not drawn');
    await page.mouse.move(box.x + 120, box.y + 250);
    await page.mouse.down();
    await page.mouse.move(box.x + 260, box.y + 320, { steps: 8 });
    await page.mouse.up();
    await writesLanded(page, before);
    await command('Select annotations');
  },
  text: async () => {
    const tool = page.getByRole('button', { name: 'Edit text', exact: true }).first();
    if ((await tool.count()) === 0 || (await tool.getAttribute('aria-pressed')) !== 'true') await command('Edit text on the page');
    const before = await writesDone(page);
    await editTextOpening(page).openWords(page.locator('[data-text-block]').first());
    await page.keyboard.type(' walked');
    const box = await page.locator('canvas.m-page:visible').first().boundingBox();
    if (box === null) throw new Error('page 1 is not drawn');
    await page.mouse.click(box.x + box.width - 12, Math.max(box.y, 230) + 20);
    await expect(page.locator('[data-kit-surface]')).toHaveCount(0, { timeout: 60_000 });
    await writesLanded(page, before);
    await command('Edit text on the page');
  },
  copy: async (round) => {
    await saveTo(join(output, `copy-${String(round)}.pdf`));
    await command('Save a copy…');
    await nothingInFlight(page);
    await page.waitForTimeout(1000);
  },
};

/** @type {Record<string, unknown>[]} */
const readings = [];
/** @param {string} when */
const read = async (when) => {
  const now = { when, ...(await reading()) };
  readings.push(now);
  console.log(`${when.padEnd(10)} total ${String(now.totalMB)} ${JSON.stringify(now.rolesMB)} heap ${String(now.pageHeapMB)} nodes ${String(now.nodes)} listeners ${String(now.listeners)} main ${JSON.stringify(now.mainMB)}`);
};

await step(`${String(ROUNDS)} rounds of ${WORK.join(', ')}, the document closed after each`, async () => {
  await read('start');
  if (KEEP) {
    const kept = join(output, 'kept.pdf');
    writeFileSync(kept, bytes);
    await open(kept);
  }
  for (let round = 1; round <= ROUNDS; round += 1) {
    if (NOTHING) {
      // THE CONTROL: the readings alone, so a cost of the instrument's is not read as the application's.
      await read(`round ${String(round)}`);
      continue;
    }
    const path = join(output, SAME ? 'repeat.pdf' : `repeat-${String(round)}.pdf`);
    if (!SAME || round === 1) writeFileSync(path, bytes);
    await open(path);
    for (const name of WORK) {
      const work = works[name];
      if (work === undefined) throw new Error(`no work called ${name}; there is ${Object.keys(works).join(', ')}`);
      await work(round);
    }
    await page.locator('.m-tab-close').last().click();
    const unsaved = page.getByRole('dialog', { name: 'Unsaved changes' });
    const deadline = Date.now() + 30_000;
    while ((await page.locator('.m-tab-close').count()) > (KEEP ? 1 : 0)) {
      if (Date.now() > deadline) throw new Error('the document did not close');
      if (await unsaved.isVisible()) await unsaved.getByRole('button', { name: 'Don’t save' }).click();
      await page.waitForTimeout(100);
    }
    if (SNAPSHOTS.includes(round)) await snapshot(join(output, `round-${String(round)}.heapsnapshot`));
    if (round === 1 || round % EVERY === 0) await read(`round ${String(round)}`);
  }
  return { readings };
});
await finish();
