// @ts-check
/** Service-worker client: registration, update detection, diagnostics, repair and the kill switch. */
import { BUILD } from '../build-info.js';
import { setState, getState } from '../store/state.js';

const HOUR = 3600000;
/** @type {ServiceWorkerRegistration|null} */
let reg = null;
let lastCheck = 0;

export const swSupported = () => 'serviceWorker' in navigator && window.isSecureContext;

export async function registerSW() {
  if (!swSupported()) { setState({ sw: { state: 'unsupported' } }); return; }
  try {
    reg = await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' });
    track(reg);
    publish();
    await checkForUpdate(true);
  } catch (e) {
    setState({ sw: { state: 'error', error: String(e) } });
  }
}

/** @param {ServiceWorkerRegistration} r */
function track(r) {
  const watch = (/** @type {ServiceWorker|null} */ w) => { if (w) w.addEventListener('statechange', publish); };
  watch(r.installing); watch(r.waiting); watch(r.active);
  r.addEventListener('updatefound', () => { watch(r.installing); publish(); });
  navigator.serviceWorker.addEventListener('controllerchange', publish);
}

function publish() {
  if (!reg) return;
  const st = reg.installing ? 'installing' : reg.waiting ? 'waiting' : reg.active ? 'active' : 'none';
  setState({
    sw: {
      state: st,
      activeState: reg.active?.state || null,
      scope: reg.scope,
      controlled: !!navigator.serviceWorker.controller,
      // A waiting worker while another is active = an update is ready.
      updateReady: !!(reg.waiting && reg.active),
    },
  });
}

/** Throttled to once per hour unless forced. @param {boolean} [force] */
export async function checkForUpdate(force = false) {
  if (!reg || !navigator.onLine) return;
  if (!force && Date.now() - lastCheck < HOUR) return;
  lastCheck = Date.now();
  setState({ lastUpdateCheck: lastCheck });
  try { await reg.update(); } catch { /* offline or server error: try again later */ }
  publish();
}

/** Apply a waiting update. The caller must make sure no workout is in progress. */
export function applyUpdate() {
  const w = reg?.waiting;
  if (!w) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  w.postMessage('SKIP_WAITING');
}

/** Compare the cache with BUILD.files. */
export async function cacheDiagnostics() {
  const out = { cache: BUILD.cache, expected: BUILD.files.length, cached: 0, missing: /** @type {string[]} */ ([]), otherCaches: /** @type {string[]} */ ([]) };
  if (!('caches' in window)) return out;
  try {
    const keys = await caches.keys();
    out.otherCaches = keys.filter((k) => k !== BUILD.cache);
    if (!keys.includes(BUILD.cache)) { out.missing = [...BUILD.files]; return out; }
    const c = await caches.open(BUILD.cache);
    const have = new Set((await c.keys()).map((r) => new URL(r.url).pathname));
    const base = new URL('./', location.href).pathname;
    for (const f of BUILD.files) { if (have.has(base + f)) out.cached++; else out.missing.push(f); }
  } catch { /* */ }
  return out;
}

/** Ask the active worker to re-run the precache. @returns {Promise<boolean>} */
export function repairCache() {
  return new Promise((resolve) => {
    const sw = navigator.serviceWorker?.controller || reg?.active;
    if (!sw) { resolve(false); return; }
    const onMsg = (/** @type {MessageEvent} */ e) => {
      if (e.data?.type === 'REPAIR_DONE') { navigator.serviceWorker.removeEventListener('message', onMsg); resolve(!!e.data.ok); }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    sw.postMessage('REPAIR');
    setTimeout(() => resolve(false), 60000);
  });
}

/** Kill switch: unregister every worker for this origin scope and delete POWR caches. Never touches IndexedDB. */
export async function unregisterAndClear() {
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('powr-')).map((k) => caches.delete(k)));
  }
}

export const buildVersion = () => BUILD.version;
export { getState };
