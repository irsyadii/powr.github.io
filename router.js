// @ts-check
/** Hash router plus a history depth counter, so in-app Back knows whether history.back() stays in the app.
 * Sheets push their own history entries (see ui/sheet.js) so Android's system Back closes them first. */

/** @type {(path:string)=>void} */
let onRoute = () => {};
let rendered = '';
/** @type {Promise<void>} */
let pendingBack = Promise.resolve();
/** @type {((s:any)=>void)[]} */
const popHandlers = [];

export const currentPath = () => decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
const depth = () => (history.state && typeof history.state.depth === 'number' ? history.state.depth : 0);

/** @param {(path:string)=>void} fn */
export function startRouter(fn) {
  onRoute = fn;
  if (!history.state || typeof history.state.depth !== 'number') history.replaceState({ depth: 0 }, '');
  addEventListener('popstate', (e) => {
    for (const h of popHandlers) h(e.state);
    resolveBack?.();
    if (currentPath() !== rendered) render();
  });
  addEventListener('hashchange', () => { if (currentPath() !== rendered) render(); });
  render();
}

function render() {
  rendered = currentPath();
  onRoute(rendered);
}

/** @param {(state:any)=>void} fn */
export function onPop(fn) { popHandlers.push(fn); }

/** @type {(() => void)|null} */
let resolveBack = null;
/** history.back() that resolves after popstate. */
export function historyBack() {
  pendingBack = new Promise((res) => {
    const t = setTimeout(done, 600); // safety: some browsers skip popstate on bfcache edge cases
    function done() { clearTimeout(t); resolveBack = null; res(); }
    resolveBack = done;
    history.back();
  });
  return pendingBack;
}
export const historyIdle = () => pendingBack;

/** Push an entry (used by sheets). @param {Record<string,any>} extra */
export async function pushEntry(extra) {
  await pendingBack;
  history.pushState({ ...extra, depth: depth() + 1 }, '');
}
export const historyState = () => history.state || {};

/** @param {string} path @param {{replace?:boolean}} [o] */
export async function navigate(path, o = {}) {
  await pendingBack;
  const url = `#${path}`;
  if (o.replace) history.replaceState({ depth: depth() }, '', url);
  else history.pushState({ depth: depth() + 1 }, '', url);
  render();
}

/** In-app Back: go back if the previous entry is ours, else replace with the fallback. @param {string} fallback */
export function back(fallback) {
  if (depth() > 0) return historyBack();
  return navigate(fallback, { replace: true });
}
