// Secondary flows: routines, folders, supersets (rest timer rule), workout bar, finish with routine update,
// edit a saved workout, repeat/cancel, custom exercise duplicate guard, exercise detail, calendar,
// measurements, unit switch, CSV export. Fails on any page error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
import { spawn } from 'node:child_process';
test('secondary flows', { timeout: 120000 }, async () => {
const PORT = 5000 + Math.floor(Math.random() * 900);
const srv = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), '--port', String(PORT), '--host', '127.0.0.1'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
const O = `http://127.0.0.1:${PORT}`;
const errs = [];
page.on('pageerror', e => errs.push('pageerror: ' + e.message + ' ' + e.stack));
page.on('console', m => { if (m.type()==='error') errs.push('console: ' + m.text()); });
const failed = [];
const step = async (name, fn) => { try { await fn(); } catch (e) { failed.push(`${name}: ${e.message.split('\n')[0]}`); } };
await page.goto(O + '/');
await page.getByRole('button', { name: 'Skip' }).click();
await page.waitForURL(/#\/workout$/);
await step('create routine', async () => {
  await page.getByRole('button', { name: 'New Routine' }).click();
  await page.locator('#re-name').fill('Push A');
  await page.getByRole('button', { name: 'Add Exercise' }).click();
  const q = page.getByRole('searchbox', { name: 'Search exercises' }).last();
  await q.fill('bench press (barbell)'); await page.locator('.pick-row', { hasText: /^Bench Press \(Barbell\)/ }).first().click();
  await q.fill('bent-over row'); await page.locator('.pick-row', { hasText: 'Bent-Over Row (Barbell)' }).first().click();
  await page.getByRole('button', { name: 'Add 2' }).click();
  await page.locator('.target-row input').first().fill('60');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.waitForURL(/#\/workout$/);
  await page.locator('.routine-card', { hasText: 'Push A' }).waitFor();
});
await step('folder', async () => {
  await page.getByRole('button', { name: 'Manage folders' }).click();
  await page.getByRole('button', { name: 'New folder' }).click();
  await page.locator('dialog input').last().fill('Strength');
  await page.locator('dialog').last().getByRole('button', { name: 'Save' }).click();
  await page.locator('.folder-row', { hasText: 'Strength' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.routine-card').getByRole('button', { name: /More options/ }).click();
  await page.getByRole('button', { name: 'Move to folder' }).click();
  await page.locator('.action-item', { hasText: 'Strength' }).click();
  await page.locator('.folder-head', { hasText: 'Strength' }).waitFor();
});
await step('start routine + superset + finish with update', async () => {
  await page.locator('.routine-card').getByRole('button', { name: 'Start' }).click();
  await page.waitForURL(/#\/workout\/active$/);
  await page.locator('.ex-card .icon-btn').first().click();
  await page.getByRole('button', { name: 'Superset with next' }).click();
  await page.locator('.ex-card.in-superset').nth(1).waitFor();
  const cards = page.locator('.ex-card');
  await cards.nth(0).locator('[data-field=reps]').first().fill('8');
  await cards.nth(0).locator('.set-check').first().click();
  await page.waitForTimeout(200);
  const t1 = await page.evaluate(async () => (await import('./js/store/state.js')).getState().active.timer);
  if (t1) throw new Error('timer started by first superset member');
  await cards.nth(1).locator('[data-field=reps]').first().fill('8');
  await cards.nth(1).locator('[data-field=weight]').first().fill('20');
  await cards.nth(1).locator('.set-check').first().click();
  await page.waitForTimeout(200);
  const t2 = await page.evaluate(async () => (await import('./js/store/state.js')).getState().active.timer);
  if (!t2) throw new Error('timer not started by last superset member');
  await page.locator('#rest-dock').getByRole('button', { name: 'Add 15 seconds' }).click();
  await page.locator('#rest-dock').getByRole('button', { name: 'Skip' }).click();
  await cards.nth(0).getByRole('button', { name: 'Add set' }).click();
  await page.mouse.click(2, 300);
  await page.locator('.aw-header .icon-btn').click();
  await page.waitForURL(/#\/workout$/);
  await page.locator('#workout-bar:not([hidden])').waitFor();
  await page.locator('#workout-bar button').click();
  await page.waitForURL(/#\/workout\/active$/);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Discard unchecked sets' }).click();
  await page.locator('#sv-upd').check();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await page.waitForURL(/#\/summary\//);
  const r = await page.evaluate(async () => (await import('./js/store/state.js')).getState().routines[0].exercises.map(e => [e.supersetGroup != null, e.sets.length]));
  assert.deepEqual(r, [[true, 1], [true, 1]], 'routine updated with the superset and set counts');
  await page.getByRole('button', { name: 'Edit workout' }).click();
  await page.locator('#ed-name').waitFor();
});
await step('edit saved workout', async () => {
  await page.locator('#ed-name').fill('Renamed');
  await page.locator('.ex-card [data-field=reps]').first().fill('9');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.locator('.screen-title', { hasText: 'Renamed' }).waitFor();
});
await step('repeat + cancel', async () => {
  await page.locator('#page').getByRole('button', { name: 'Repeat workout' }).click();
  await page.waitForURL(/#\/workout\/active$/);
  await page.getByRole('button', { name: 'Cancel Workout' }).click();
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await page.waitForURL(/#\/workout$/);
});
await step('custom exercise + duplicate guard', async () => {
  await page.click('#tabbar [data-tab="exercises"]');
  await page.locator('#tab-exercises').getByRole('button', { name: 'Create exercise' }).click();
  await page.locator('#ex-name').fill('bench press (barbell)');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByText('An exercise with this name already exists.').waitFor();
  await page.locator('#ex-name').fill('Zercher Squat');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.waitForURL(/#\/exercise\//);
  await page.getByRole('radio', { name: 'Records' }).click();
  await page.getByRole('radio', { name: 'Notes' }).click();
  await page.locator('#page textarea').fill('Elbows in');
  await page.locator('#page textarea').blur();
});
await step('exercise detail charts', async () => {
  await page.goto(O + '/#/exercise/seed-' + 'ab-wheel');
  await page.getByRole('radio', { name: 'Charts' }).click();
  await page.getByRole('radio', { name: 'History' }).click();
});
await step('profile calendar + measurement', async () => {
  await page.goto(O + '/#/profile');
  await page.locator('.cal-day.has-workout').first().click();
  await page.locator('dialog .workout-card').first().waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.locator('#ms-val').fill('82.4');
  await page.locator('dialog').getByRole('button', { name: 'Save' }).click();
  await page.locator('.list-row', { hasText: '82.4' }).waitFor();
});
await step('settings lb + plate calc', async () => {
  await page.goto(O + '/#/settings/workouts');
  await page.getByRole('radio', { name: 'lb' }).click();
  await page.waitForTimeout(300);
  await page.goto(O + '/#/history');
  await page.locator('.workout-card').first().click();
  await page.waitForTimeout(300);
  await page.locator('#page .set-line .mono', { hasText: '132.28×9' }).first().waitFor(); // 60 kg shown in lb
});
await step('csv export', async () => {
  await page.goto(O + '/#/settings/data');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export sets (CSV)' }).click()]);
  const fs = await import('node:fs');
  const lines = fs.readFileSync(await dl.path(), 'utf8').split('\r\n');
  assert.equal(lines[0], 'workout_id,date,workout_name,exercise,set_index,type,weightKg,reps,durationSec,distanceM,rpe');
  assert.match(lines[1], /,Renamed,Bench Press \(Barbell\),1,normal,60,9,,,$/);
});
await browser.close(); srv.kill();
assert.deepEqual(failed, []);
assert.deepEqual(errs, []);
});
