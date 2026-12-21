// Regression: hosts with "pretty URLs" (Cloudflare Pages) answer /index.html with 308 → /.
// A cached redirected response served for a navigation is rejected by the browser
// ("response served by service worker has redirections"). The app must still open,
// online and offline, after the tab is closed and reopened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = 6000 + Math.floor(Math.random() * 900);
const ORIGIN = `http://127.0.0.1:${PORT}`;

test('works behind a host that redirects /index.html to /', { timeout: 120000 }, async () => {
  const srv = spawn(process.execPath, [join(ROOT, 'scripts/serve.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--pretty-urls'], { stdio: 'ignore' });
  const dir = mkdtempSync(join(tmpdir(), 'powr-redirect-'));
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 } });
  try {
    await new Promise((r) => setTimeout(r, 400));
    // Sanity: the test server really redirects like Cloudflare.
    const probe = await fetch(`${ORIGIN}/index.html`, { redirect: 'manual' });
    assert.equal(probe.status, 308);

    let page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    const redirected = await page.evaluate(async () => {
      const { BUILD } = await import('./js/build-info.js');
      const c = await caches.open(BUILD.cache);
      const keys = await c.keys();
      const bad = [];
      for (const k of keys) if ((await c.match(k)).redirected) bad.push(k.url);
      return { count: keys.length, expected: BUILD.files.length, bad };
    });
    assert.equal(redirected.count, redirected.expected, 'precache complete');
    assert.deepEqual(redirected.bad, [], 'no redirected responses in the cache');

    for (const offline of [false, true]) {
      // "Close the session": close the tab, then open the app again.
      await page.close();
      await ctx.setOffline(offline);
      page = await ctx.newPage();
      const resp = await page.goto(`${ORIGIN}/`);
      assert.ok(resp && resp.ok(), `navigation ok (offline=${offline})`);
      assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'controlled by SW');
      await page.waitForSelector('#tabbar .tab', { state: 'attached', timeout: 15000 });
    }
  } finally {
    await ctx.close(); srv.kill(); rmSync(dir, { recursive: true, force: true });
  }
});
