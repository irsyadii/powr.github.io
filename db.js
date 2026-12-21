// @ts-check
/** Minimal promise wrapper over IndexedDB. No library. All app writes go through repo.js. */

export const DB_NAME = 'powr';
export const DB_VERSION = 1;

/** Stepwise migrations. MIGRATIONS[n] upgrades from version n to n+1. Never edit a shipped step; append.
 * @type {((db: IDBDatabase, tx: IDBTransaction) => void)[]} */
export const MIGRATIONS = [
  // 0 → 1: initial schema
  (db) => {
    db.createObjectStore('meta');
    const ex = db.createObjectStore('exercises', { keyPath: 'id' });
    ex.createIndex('nameLower', 'nameLower');
    ex.createIndex('primaryMuscle', 'primaryMuscle');
    db.createObjectStore('folders', { keyPath: 'id' });
    db.createObjectStore('routines', { keyPath: 'id' });
    const w = db.createObjectStore('workouts', { keyPath: 'id' });
    w.createIndex('startedAt', 'startedAt');
    db.createObjectStore('measurements', { keyPath: 'id' });
    db.createObjectStore('records', { keyPath: 'exerciseId' });
  },
];

export const STORES = ['meta', 'exercises', 'folders', 'routines', 'workouts', 'measurements', 'records'];

/** @param {IDBRequest|IDBTransaction} r */
function done(r) {
  return new Promise((resolve, reject) => {
    if ('oncomplete' in r && !('result' in r)) {
      const t = /** @type {IDBTransaction} */ (r);
      t.oncomplete = () => resolve(undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new DOMException('Transaction aborted', 'AbortError'));
    } else {
      const q = /** @type {IDBRequest} */ (r);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    }
  });
}

/** @type {Promise<IDBDatabase>|null} */
let dbp = null;
/** @type {(() => void)|null} */
let onVersionChange = null;

/** @param {() => void} fn */
export function setVersionChangeHandler(fn) { onVersionChange = fn; }

/** @param {string} [name] @param {number} [version] @returns {Promise<IDBDatabase>} */
export function openDB(name = DB_NAME, version = DB_VERSION) {
  if (dbp && name === DB_NAME) return dbp;
  const p = new Promise((resolve, reject) => {
    let req;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('IndexedDB is not available');
      req = indexedDB.open(name, version);
    } catch (e) { reject(e); return; }
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = /** @type {IDBTransaction} */ (req.transaction);
      for (let v = ev.oldVersion; v < (ev.newVersion ?? version); v++) MIGRATIONS[v](db, tx);
    };
    req.onblocked = () => reject(new Error('Database upgrade is blocked by another open POWR tab. Close other tabs and reload.'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); if (name === DB_NAME) dbp = null; onVersionChange?.(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  if (name === DB_NAME) dbp = p.catch((e) => { dbp = null; throw e; });
  return p;
}

/** Close and forget the cached connection (tests, wipe). */
export async function closeDB() {
  if (!dbp) return;
  const db = await dbp.catch(() => null);
  db?.close();
  dbp = null;
}

/**
 * Run fn inside one transaction and resolve with its return value only after the transaction COMPLETES.
 * @template T
 * @param {string|string[]} stores @param {IDBTransactionMode} mode
 * @param {(s: Record<string, IDBObjectStore>, tx: IDBTransaction) => T|Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function tx(stores, mode, fn) {
  const db = await openDB();
  const names = Array.isArray(stores) ? stores : [stores];
  const t = db.transaction(names, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  /** @type {Record<string, IDBObjectStore>} */
  const s = {};
  for (const n of names) s[n] = t.objectStore(n);
  const completion = done(t);
  let result;
  try {
    result = await fn(s, t);
  } catch (e) {
    try { t.abort(); } catch { /* already finished */ }
    await completion.catch(() => {});
    throw e;
  }
  await completion;
  return result;
}

/** @param {IDBRequest} r */
export const req = (r) => done(r);

/** @param {string} store @param {IDBValidKey} key */
export const get = (store, key) => tx(store, 'readonly', (s) => req(s[store].get(key)));
/** @param {string} store */
export const getAll = (store) => tx(store, 'readonly', (s) => req(s[store].getAll()));
/** @param {string} store @param {any} value @param {IDBValidKey} [key] */
export const put = (store, value, key) => tx(store, 'readwrite', (s) => { s[store].put(value, key); });
/** @param {string} store @param {IDBValidKey} key */
export const del = (store, key) => tx(store, 'readwrite', (s) => { s[store].delete(key); });
/** @param {string} store */
export const count = (store) => tx(store, 'readonly', (s) => req(s[store].count()));

/**
 * Page through an index in descending order.
 * @param {string} store @param {string} index @param {number|null} below exclusive upper bound (null = from the end) @param {number} limit
 */
export function pageDesc(store, index, below, limit) {
  return tx(store, 'readonly', (s) => new Promise((resolve, reject) => {
    const range = below == null ? null : IDBKeyRange.upperBound(below, true);
    const r = s[store].index(index).openCursor(range, 'prev');
    /** @type {any[]} */
    const out = [];
    r.onsuccess = () => {
      const c = r.result;
      if (!c || out.length >= limit) { resolve(out); return; }
      out.push(c.value);
      c.continue();
    };
    r.onerror = () => reject(r.error);
  }));
}

/** @param {any} e */
export function isQuotaError(e) {
  return !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message)));
}
