// Schema, update deferral during a workout (N10), and the offline kill switch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

async function setup() {
  const site = mkdtempSync(join(tmpdir(), 'powr-site-'));
  for (const d of ['css', 'js', 'fonts', 'icons', 'svg', 'scripts']) cpSync(join(ROOT, d), join(site, d), { recursive: true });
  for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'package.json']) cpSync(join(ROOT, f), join(site, f));
  const port = 7000 + Math.floor(Math.random() * 900);
  const srv = spawn(process.execPath, [join(site, 'scripts/serve.mjs'), '--port', String(port), '--host', '127.0.0.1', '--root', site], { stdio: 'ignore' });
  const prof = mkdtempSync(join(tmpdir(), 'powr-prof-'));
  const ctx = await chromium.launchPersistentContext(prof, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await new Promise((r) => setTimeout(r, 400));
  const page = ctx.pages()[0] || await ctx.newPage();
  const origin = `http://127.0.0.1:${port}`;
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.waitForURL(/#\/workout$/);
  const done = async () => { await ctx.close(); srv.kill(); rmSync(site, { recursive: true, force: true }); rmSync(prof, { recursive: true, force: true }); };
  return { site, page, ctx, origin, done };
}

test('IndexedDB schema v1 matches the migration', { timeout: 60000 }, async () => {
  const { page, done } = await setup();
  try {
    const schema = await page.evaluate(() => new Promise((resolve) => {
      const r = indexedDB.open('powr');
      r.onsuccess = () => {
        const db = r.result;
        const stores = [...db.objectStoreNames].sort();
        const t = db.transaction(stores, 'readonly');
        const idx = Object.fromEntries(stores.map((s) => [s, { keyPath: t.objectStore(s).keyPath, indexes: [...t.objectStore(s).indexNames].sort() }]));
        resolve({ version: db.version, stores, idx });
        db.close();
      };
    }));
    assert.equal(schema.version, 1);
    assert.deepEqual(schema.stores, ['exercises', 'folders', 'measurements', 'meta', 'records', 'routines', 'workouts']);
    assert.deepEqual(schema.idx.exercises, { keyPath: 'id', indexes: ['nameLower', 'primaryMuscle'] });
    assert.deepEqual(schema.idx.workouts, { keyPath: 'id', indexes: ['startedAt'] });
    assert.deepEqual(schema.idx.records, { keyPath: 'exerciseId', indexes: [] });
    assert.equal(schema.idx.meta.keyPath, null);
    const seeded = await page.evaluate(async () => (await import('./js/store/state.js')).getState().exercises.size);
    assert.ok(seeded >= 150);
  } finally { await done(); }
});

test('an update is never applied while a workout is in progress (N10)', { timeout: 90000 }, async () => {
  const { site, page, origin, done } = await setup();
  try {
    await page.getByRole('button', { name: 'Start Empty Workout' }).click();
    await page.waitForURL(/#\/workout\/active$/);
    await page.evaluate(() => { window.__marker = 'same-page'; });
    // Deploy "v2": change a shipped file and re-stamp.
    const css = join(site, 'css/screens.css');
    writeFileSync(css, readFileSync(css, 'utf8') + '\n/* v2 */\n');
    execFileSync(process.execPath, [join(site, 'scripts/stamp.mjs')]);
    await page.evaluate(async () => { const { checkForUpdate } = await import('./js/util/sw.js'); await checkForUpdate(true); });
    await page.waitForFunction(async () => (await import('./js/store/state.js')).getState().sw?.updateReady === true, null, { timeout: 30000 });
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(() => window.__marker), 'same-page', 'no reload during the workout');
    assert.equal(await page.locator('.toast', { hasText: 'Update ready' }).count(), 0, 'no update prompt during the workout');
    // End the workout: the update is offered, and applying it reloads into the new build.
    await page.getByRole('button', { name: 'Cancel Workout' }).click();
    await page.getByRole('button', { name: 'Discard workout' }).click();
    await page.locator('.toast', { hasText: 'Update ready' }).waitFor();
    const before = await page.evaluate(async () => (await import('./js/build-info.js')).BUILD.version);
    await Promise.all([page.waitForEvent('load'), page.locator('.toast', { hasText: 'Update ready' }).getByRole('button', { name: 'Reload' }).click()]);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const keys = await page.evaluate(() => caches.keys());
    assert.equal(keys.filter((k) => k.startsWith('powr-shell-')).length, 1, 'old cache deleted');
    assert.notEqual(keys[0], `powr-shell-${before}`);
    void origin;
  } finally { await done(); }
});

test('kill switch works offline and keeps workout data', { timeout: 60000 }, async () => {
  const { page, ctx, origin, done } = await setup();
  try {
    await page.evaluate(async () => { const repo = await import('./js/store/repo.js'); await repo.saveSettings({ weekStart: 0 }); });
    await ctx.setOffline(true);
    await page.goto(`${origin}/#/recovery`);
    await page.getByTestId('kill-switch').click();
    await page.getByText('Service worker removed').waitFor();
    const after = await page.evaluate(async () => ({
      regs: (await navigator.serviceWorker.getRegistrations()).length,
      caches: (await caches.keys()).filter((k) => k.startsWith('powr-')).length,
      weekStart: (await import('./js/store/state.js')).getState().settings.weekStart,
      dbs: (await indexedDB.databases()).map((d) => d.name),
    }));
    assert.deepEqual(after, { regs: 0, caches: 0, weekStart: 0, dbs: ['powr'] });
  } finally { await done(); }
});
