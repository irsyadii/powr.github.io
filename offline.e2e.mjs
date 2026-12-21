// End-to-end: install → offline → log → kill → restore → finish → export → wipe → import → equality.
// Requires Playwright with Chromium (dev only):  npm run test:e2e
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = 8000 + Math.floor(Math.random() * 900);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.POWR_SHOTS || '';

async function shot(page, name) { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); }

test('offline-first core loop', { timeout: 180000 }, async () => {
  const srv = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), '--port', String(PORT), '--host', '127.0.0.1'], { stdio: 'ignore' });
  const dir = mkdtempSync(join(tmpdir(), 'powr-e2e-'));
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  const foreign = [];
  const errors = [];
  ctx.on('request', (r) => { if (!r.url().startsWith(ORIGIN) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url()); });
  const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
  try {
    await new Promise((r) => setTimeout(r, 400));
    let page = ctx.pages()[0] || await ctx.newPage();
    watch(page);
    await page.goto(`${ORIGIN}/`);
    // Phase 0: service worker active and controlling, full precache present.
    await page.waitForFunction(async () => { const r = await navigator.serviceWorker.ready; return !!r.active && r.active.state === 'activated'; }, null, { timeout: 30000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    const cacheOk = await page.evaluate(async () => {
      const { BUILD } = await import('./js/build-info.js');
      const c = await caches.open(BUILD.cache);
      return (await c.keys()).length === BUILD.files.length;
    });
    assert.equal(cacheOk, true, 'precache complete');

    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForURL(/#\/workout$/);

    // Offline: reload from cache, all four tabs render.
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#tabbar .tab');
    for (const [tab, title] of [['history', 'History'], ['exercises', 'Exercises'], ['profile', null], ['workout', 'Workout']]) {
      await page.click(`#tabbar [data-tab="${tab}"]`);
      await page.waitForURL(new RegExp(`#/${tab}$`));
      if (title) await page.locator(`#tab-${tab} .screen-title`, { hasText: title }).first().waitFor();
      else await page.locator('#tab-profile img.lockup').waitFor();
    }
    await shot(page, '02-workout-tab-offline');

    // Start a workout, add an exercise, log and check two sets.
    await page.getByRole('button', { name: 'Start Empty Workout' }).click();
    await page.waitForURL(/#\/workout\/active$/);
    await page.getByRole('button', { name: 'Add Exercise' }).click();
    await page.getByRole('searchbox', { name: 'Search exercises' }).last().fill('bench press barbell');
    await page.locator('.pick-row', { hasText: 'Bench Press (Barbell)' }).first().click();
    await page.getByRole('button', { name: 'Add 1' }).click();
    const card = page.locator('.ex-card').first();
    await card.waitFor();
    await card.locator('[data-field=weight]').first().fill('100');
    await card.locator('[data-field=reps]').first().fill('5');
    await card.locator('.set-check').first().click();
    await page.locator('#rest-dock:not([hidden]) .rd-time').waitFor();
    await card.getByRole('button', { name: 'Add set' }).click();
    await card.locator('.set-row').nth(1).waitFor();
    // pre-filled from the previous set; check it
    assert.equal(await card.locator('[data-field=weight]').nth(1).inputValue(), '100');
    await card.locator('.set-check').nth(1).click();
    await shot(page, '03-active');
    const elapsedBefore = await page.evaluate(() => Date.now());

    // Kill the page and reopen (still offline): the draft and timer are restored.
    await page.waitForTimeout(400); // ≤150 ms debounce + transaction
    await page.close();
    page = await ctx.newPage();
    watch(page);
    await page.goto(`${ORIGIN}/`);
    await page.waitForURL(/#\/workout\/active$/);
    const rows = page.locator('.ex-card .set-row');
    assert.equal(await rows.count(), 2);
    assert.equal(await page.locator('.set-row.is-done').count(), 2);
    await page.locator('#rest-dock:not([hidden]) .rd-time').waitFor();
    const elapsed = await page.locator('.aw-elapsed').textContent();
    assert.match(elapsed, /^0:0\d$/, `elapsed restored (${elapsed}, ${Date.now() - elapsedBefore} ms later)`);

    // Finish → save → summary → History.
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.waitForURL(/#\/summary\//);
    await page.locator('.summary-num', { hasText: 'Workout #1' }).waitFor();
    await shot(page, '04-summary');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.waitForURL(/#\/history$/);
    await page.locator('.workout-card').first().waitFor();
    assert.equal(await page.locator('.workout-card').count(), 1);
    await shot(page, '05-history');

    // Export JSON (download path).
    await page.goto(`${ORIGIN}/#/settings/data`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup (JSON)' }).click()]);
    const exported = JSON.parse(readFileSync(await dl.path(), 'utf8'));
    assert.equal(exported.app, 'powr');
    assert.equal(exported.data.workouts.length, 1);
    assert.equal(exported.data.workouts[0].exercises[0].sets.length, 2);
    assert.equal(exported.data.workouts[0].exercises[0].sets[0].weightKg, 100);

    // Wipe the database, reload, import, compare.
    await page.evaluate(() => new Promise((res, rej) => { const r = indexedDB.deleteDatabase('powr'); r.onsuccess = res; r.onerror = rej; r.onblocked = () => setTimeout(res, 500); }));
    await page.goto(`${ORIGIN}/#/history`);
    await page.reload();
    await page.waitForURL(/#\/welcome$/);
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForURL(/#\/workout$/);
    await page.goto(`${ORIGIN}/#/settings/data`);
    await page.getByRole('button', { name: 'Import backup' }).waitFor();
    await shot(page, '06-before-import');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import backup' }).click()]);
    await chooser.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
    await page.getByRole('button', { name: 'Replace all' }).click();
    await page.getByRole('button', { name: 'Replace all' }).last().click();
    await page.locator('.toast', { hasText: 'Import complete' }).waitFor();
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup (JSON)' }).click()]);
    const again = JSON.parse(readFileSync(await dl2.path(), 'utf8'));
    const byId = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(byId(again.data.workouts), byId(exported.data.workouts));
    assert.deepEqual(byId(again.data.exercises).map((e) => e.id), byId(exported.data.exercises).map((e) => e.id));
    assert.deepEqual(again.data.settings, exported.data.settings);

    // Records were rebuilt from the imported workout.
    const rec = await page.evaluate(async () => (await import('./js/store/state.js')).getState().records.get('seed-bb-bench')?.best?.heaviest?.value);
    assert.equal(rec, 100);

    assert.deepEqual(foreign, [], 'no request left the origin');
    assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), [], 'no page errors');
  } finally {
    await ctx.close();
    srv.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
