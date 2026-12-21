// Live PR toast, tap targets on the active screen (N8), 200 % text size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const now = Date.now();
const W = (id, daysAgo, kg, reps) => ({ id, name: 'Push', routineId: null, startedAt: now - daysAgo * 86400000, endedAt: now - daysAgo * 86400000 + 3600000, tzOffsetMin: 0, durationSec: 3600, notes: '', tags: [], createdAt: now, updatedAt: now,
  exercises: [{ id: `${id}x`, exerciseId: 'seed-bb-bench', nameSnapshot: 'Bench Press (Barbell)', typeSnapshot: 'weight_reps', notes: '', restSec: 90, supersetGroup: null, sets: [{ id: `${id}s`, type: 'normal', weightKg: kg, reps, done: true }] }] });

test('live PR toast, tap targets ≥ 48 px, 200 % text', { timeout: 90000 }, async () => {
  const port = 6000 + Math.floor(Math.random() * 900);
  const srv = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), '--port', String(port), '--host', '127.0.0.1'], { stdio: 'ignore' });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await new Promise((r) => setTimeout(r, 400));
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForURL(/#\/workout$/);
    // Seed history through the import path.
    await page.evaluate(async (data) => {
      const { validateExport } = await import('./js/domain/validate.js');
      const repo = await import('./js/store/repo.js');
      const { getState } = await import('./js/store/state.js');
      const exercises = [...getState().exercises.values()];
      const v = validateExport({ app: 'powr', schemaVersion: 1, data: { exercises, workouts: data } });
      if (!v.ok) throw new Error(v.error);
      await repo.importData(v.data, 'merge');
    }, [W('h1', 9, 100, 5), W('h2', 2, 100, 5)]);

    await page.getByRole('button', { name: 'Start Empty Workout' }).click();
    await page.getByRole('button', { name: 'Add Exercise' }).click();
    await page.getByRole('searchbox', { name: 'Search exercises' }).last().fill('bench press (barbell)');
    await page.locator('.pick-row', { hasText: 'Bench Press (Barbell)' }).first().click();
    await page.getByRole('button', { name: 'Add 1' }).click();
    const card = page.locator('.ex-card').first();
    // Previous column shows the last session.
    assert.equal((await card.locator('.set-prev').first().textContent()).trim(), '100×5');
    // Tap PREVIOUS copies it; change weight to 102.5 and check → NEW PR (heaviest weight).
    await card.locator('.set-prev').first().click();
    assert.equal(await card.locator('[data-field=reps]').first().inputValue(), '5');
    await card.locator('[data-field=weight]').first().fill('102.5');
    await card.locator('[data-field=weight]').first().blur();
    await card.locator('.set-check').first().click();
    await page.locator('.toast-pr', { hasText: 'Heaviest weight' }).first().waitFor();
    await card.locator('.pr-line', { hasText: 'Heaviest weight' }).waitFor();

    // N8: every interactive element on the active screen has a ≥ 48×48 hit area.
    await page.mouse.click(2, 300);
    const small = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('#active button, #active input, #rest-dock button')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const b = getComputedStyle(el, '::before');
        const ext = b.position === 'absolute' && b.content !== 'none' ? -2 * parseFloat(b.top || '0') : 0;
        const ew = b.position === 'absolute' && b.content !== 'none' ? -2 * parseFloat(b.left || '0') : 0;
        if (r.height + ext < 47.5 || r.width + ew < 47.5) out.push(`${el.className || el.tagName} ${Math.round(r.width + ew)}×${Math.round(r.height + ext)}`);
      }
      return out;
    });
    assert.deepEqual(small, [], 'tap targets ≥ 48 px');

    // 200 % text size: primary actions stay visible and unclipped.
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
    await page.waitForTimeout(200);
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.aw-finish, .aw-actions .btn-secondary')].filter((b) => {
      const r = b.getBoundingClientRect();
      return b.scrollWidth > b.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1;
    }).map((b) => b.textContent));
    assert.deepEqual(clipped, [], 'primary actions not clipped at 200 %');
  } finally {
    await browser.close();
    srv.kill();
  }
});
