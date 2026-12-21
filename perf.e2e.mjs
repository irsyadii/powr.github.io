// Performance measurements (desktop headless Chromium in CI, NOT a phone). Prints numbers; asserts generous ceilings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { generate } from '../fixtures/generate.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = 9000 + Math.floor(Math.random() * 900);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.POWR_SHOTS || '';

test('performance budgets (measured)', { timeout: 240000 }, async () => {
  const { BUILD } = await import('../../js/build-info.js');
  let shell = 0, fonts = 0, icons = 0;
  for (const f of BUILD.files) {
    const b = statSync(join(ROOT, f)).size;
    if (/\.(html|css|js)$/.test(f)) shell += b; else if (f.endsWith('.woff2')) fonts += b; else icons += b;
  }
  const { gzipSync } = await import('node:zlib');
  let gz = 0;
  for (const f of BUILD.files) if (/\.(html|css|js)$/.test(f)) gz += gzipSync(readFileSync(join(ROOT, f))).length;
  console.log(`# shell (HTML+CSS+JS): ${(shell / 1024).toFixed(1)} KB uncompressed, ${(gz / 1024).toFixed(1)} KB gzip; fonts ${(fonts / 1024).toFixed(1)} KB; icons/svg/licences ${(icons / 1024).toFixed(1)} KB`);

  const srv = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), '--port', String(PORT), '--host', '127.0.0.1'], { stdio: 'ignore' });
  const dir = mkdtempSync(join(tmpdir(), 'powr-perf-'));
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await new Promise((r) => setTimeout(r, 400));
    const page = ctx.pages()[0] || await ctx.newPage();
    page.on('pageerror', (e) => console.log('# pageerror', e.message));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForURL(/#\/workout$/);

    // Import 1,000 workouts × 6 exercises × 4 sets.
    const file = JSON.stringify(generate(1000));
    const t0 = Date.now();
    await page.goto(`${ORIGIN}/#/settings/data`);
    await page.getByRole('button', { name: 'Import backup' }).waitFor();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import backup' }).click()]);
    await chooser.setFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    await page.getByRole('button', { name: 'Merge' }).click();
    await page.locator('.toast', { hasText: 'Import complete' }).waitFor({ timeout: 120000 });
    console.log(`# import + records rebuild of 1,000 workouts: ${Date.now() - t0} ms (${(file.length / 1024 / 1024).toFixed(1)} MB JSON)`);

    // Cold start from cache, offline.
    await ctx.setOffline(true);
    await page.goto(`${ORIGIN}/#/history`);
    await page.reload();
    await page.locator('.workout-card').nth(29).waitFor();
    const nav = await page.evaluate(() => {
      const m = performance.getEntriesByName('powr-interactive')[0];
      return { interactive: m ? m.startTime : -1 };
    });
    console.log(`# cold start (offline, from cache) to router start: ${nav.interactive.toFixed(0)} ms`);

    // History first page: from tab switch to 30 cards.
    await page.click('#tabbar [data-tab="workout"]');
    const hist = await page.evaluate(async () => {
      const { getState, setState } = await import('./js/store/state.js');
      setState({ dataVersion: getState().dataVersion + 1 }); // force a fresh history render
      const db = await import('./js/store/db.js');
      // The IndexedDB cursor path (what a cold History tab uses before the full list is cached).
      const t = performance.now();
      const page = await db.pageDesc('workouts', 'startedAt', null, 30);
      const tIdb = performance.now() - t;
      return { tIdb, n: page.length };
    });
    const tClick = Date.now();
    await page.click('#tabbar [data-tab="history"]');
    await page.locator('#tab-history .workout-card').nth(29).waitFor();
    console.log(`# history first page: IndexedDB query ${hist.tIdb.toFixed(1)} ms for ${hist.n} rows; tab switch to 30 cards rendered ${Date.now() - tClick} ms (includes Playwright overhead)`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, '10-history-1000.png') });

    // Check a set → UI updated.
    await page.click('#tabbar [data-tab="workout"]');
    await page.getByRole('button', { name: 'Start Empty Workout' }).click();
    await page.getByRole('button', { name: 'Add Exercise' }).click();
    await page.locator('.pick-row').first().click();
    await page.getByRole('button', { name: 'Add 1' }).click();
    await page.locator('.ex-card [data-field=reps]').first().fill('5');
    await page.locator('.ex-card [data-field=reps]').first().blur();
    const checkMs = await page.evaluate(() => new Promise((resolve) => {
      const btn = document.querySelector('.ex-card .set-check');
      const row = btn.closest('.set-row');
      const t = performance.now();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      resolve(row.classList.contains('is-done') ? performance.now() - t : -1);
    }));
    console.log(`# check a set → row updated (synchronous): ${checkMs.toFixed(2)} ms`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, '11-active-with-prev.png') });

    assert.ok(checkMs >= 0 && checkMs < 50, 'check a set < 50 ms');
    assert.ok(hist.tIdb < 300, 'history first page query < 300 ms');
    assert.ok(nav.interactive > 0 && nav.interactive < 1000, 'cold start < 1 s (desktop)');
    console.log(`# shell budget ≤ 250 KB: ${shell <= 250 * 1024 ? 'met' : 'NOT met'}`);
  } finally {
    await ctx.close();
    srv.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
