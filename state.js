// @ts-check
/** One small store. subscribe(selector, fn) calls fn only when the selected slice changes (===). */

/** @type {Record<string, any>} */
let state = {};
/** @type {Set<{sel:(s:any)=>any, fn:(v:any, s:any)=>void, last:any}>} */
const subs = new Set();
let scheduled = false;

export function getState() { return state; }

/** Shallow-merge a patch and notify subscribers on the next microtask. @param {Record<string, any>} patch */
export function setState(patch) {
  state = { ...state, ...patch };
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

function flush() {
  scheduled = false;
  for (const s of [...subs]) {
    const v = s.sel(state);
    if (v !== s.last) { s.last = v; try { s.fn(v, state); } catch (e) { reportError(e); } }
  }
}

/** @param {(s:any)=>any} sel @param {(v:any, s:any)=>void} fn @returns {() => void} */
export function subscribe(sel, fn) {
  const s = { sel, fn, last: sel(state) };
  subs.add(s);
  return () => subs.delete(s);
}

/** @type {(e:any)=>void} */
let reportError = (e) => console.error(e);
/** @param {(e:any)=>void} fn */
export function setErrorReporter(fn) { reportError = fn; }
