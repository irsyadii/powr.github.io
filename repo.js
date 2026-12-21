// @ts-check
/** The only module that writes to IndexedDB. Screens call these functions. */
import * as db from './db.js';
import { getState, setState } from './state.js';
import { SEED_EXERCISES, SEED_VERSION } from '../domain/seed.js';
import { deriveRecords, sessionsByExercise } from '../domain/records.js';
import { mergeSettings } from '../domain/defaults.js';
import { mergeById, SCHEMA_VERSION } from '../domain/validate.js';
import { uuid } from '../util/uuid.js';

const SOURCE_STORES = ['exercises', 'folders', 'routines', 'workouts', 'measurements'];

/** Run a write; on failure keep app state in memory and raise the persistent save-error banner. 
 * @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
async function write(fn) {
  try {
    const r = await fn();
    if (getState().saveError) setState({ saveError: null });
    return r;
  } catch (e) {
    setState({ saveError: db.isQuotaError(e) ? 'quota' : 'other' });
    throw e;
  }
}

/* ---------- boot ---------- */

export async function boot() {
  await db.openDB();
  await seedIfNeeded();
  const s = await db.tx(['meta', 'exercises', 'folders', 'routines', 'records', 'measurements', 'workouts'], 'readonly', async (st) => {
    const [settings, active, lastBackupAt, installId, exercises, folders, routines, records, measurements, workoutCount] = await Promise.all([
      db.req(st.meta.get('settings')), db.req(st.meta.get('activeWorkout')), db.req(st.meta.get('lastBackupAt')),
      db.req(st.meta.get('installId')), db.req(st.exercises.getAll()), db.req(st.folders.getAll()),
      db.req(st.routines.getAll()), db.req(st.records.getAll()), db.req(st.measurements.getAll()), db.req(st.workouts.count()),
    ]);
    return { settings, active, lastBackupAt, installId, exercises, folders, routines, records, measurements, workoutCount };
  });
  if (!s.installId) await db.put('meta', uuid(), 'installId').catch(() => {});
  setState({
    settings: mergeSettings(s.settings),
    active: s.active || null,
    lastBackupAt: s.lastBackupAt || null,
    exercises: new Map(s.exercises.map((/** @type {any} */ e) => [e.id, e])),
    folders: sortByOrder(s.folders),
    routines: sortByOrder(s.routines),
    records: new Map(s.records.map((/** @type {any} */ r) => [r.exerciseId, r])),
    measurements: s.measurements,
    workoutCount: s.workoutCount,
    dataVersion: 1,
  });
}

/** @param {any[]} list */
function sortByOrder(list) { return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name))); }

async function seedIfNeeded() {
  const current = await db.get('meta', 'seedVersion');
  if (current >= SEED_VERSION) return;
  const now = Date.now();
  await db.tx(['exercises', 'meta'], 'readwrite', async (st) => {
    for (const s of SEED_EXERCISES) {
      const id = `seed-${s.seedId}`;
      const existing = await db.req(st.exercises.get(id));
      if (existing && existing.userModified) continue;
      st.exercises.put({
        id, name: s.name, nameLower: s.name.toLowerCase(), type: s.type, primaryMuscle: s.primaryMuscle,
        secondary: s.secondary, equipment: s.equipment, isCustom: false, seedId: s.seedId, userModified: false,
        archived: existing?.archived ?? false, notes: existing?.notes ?? '', restSec: existing?.restSec ?? null,
        createdAt: existing?.createdAt ?? now, updatedAt: existing?.updatedAt ?? now,
      });
    }
    st.meta.put(SEED_VERSION, 'seedVersion');
  });
}

/* ---------- meta / settings ---------- */

/** @param {Record<string, any>} patch */
export async function saveSettings(patch) {
  const settings = mergeSettings({ ...getState().settings, ...patch });
  setState({ settings });
  await write(() => db.put('meta', settings, 'settings'));
}

/** @param {string} key */
export const getMeta = (key) => db.get('meta', key);
/** @param {string} key @param {any} value */
export const setMeta = (key, value) => write(() => db.put('meta', value, key));

/* ---------- active workout draft ---------- */

let draftTimer = 0;
/** @type {any} */
let pendingDraft;
let draftWrite = Promise.resolve();

/** Debounced (≤150 ms) draft write. The in-memory state is updated immediately by the caller. @param {any} draft */
export function queueDraft(draft) {
  pendingDraft = draft;
  clearTimeout(draftTimer);
  draftTimer = /** @type {any} */ (setTimeout(flushDraft, 150));
}

/** Write the pending draft now. Resolves after the transaction completes. */
export function flushDraft() {
  clearTimeout(draftTimer);
  if (pendingDraft === undefined) return draftWrite;
  const d = pendingDraft;
  pendingDraft = undefined;
  setState({ draftSaving: true });
  draftWrite = draftWrite.then(() => write(() => d ? db.put('meta', d, 'activeWorkout') : db.del('meta', 'activeWorkout')))
    .then(() => setState({ draftSaving: false, draftSavedAt: Date.now() }))
    .catch(() => setState({ draftSaving: false }));
  return draftWrite;
}

/* ---------- workouts ---------- */

/** @type {Promise<any[]>|null} */
let allCache = null;
export function allWorkouts() {
  if (getState().readOnly) return Promise.resolve([]);
  if (!allCache) allCache = db.getAll('workouts').then((l) => l.sort((/** @type {any} */ a, /** @type {any} */ b) => b.startedAt - a.startedAt));
  return allCache;
}
function invalidate() { allCache = null; setState({ dataVersion: (getState().dataVersion || 0) + 1 }); }

/** @param {number|null} below @param {number} limit */
export function workoutPage(below, limit) {
  if (getState().readOnly) return Promise.resolve([]);
  if (allCache) return allCache.then((l) => l.filter((w) => below == null || w.startedAt < below).slice(0, limit));
  return db.pageDesc('workouts', 'startedAt', below, limit);
}

/** @param {string} id */
export const getWorkout = (id) => db.get('workouts', id);

/** Save (create or replace) a workout and rebuild records of every exercise it touches.
 * @param {any} w @param {{clearDraft?:boolean}} [opt] */
export async function saveWorkout(w, opt = {}) {
  const prev = await db.get('workouts', w.id);
  const touched = new Set([...(w.exercises || []), ...(prev?.exercises || [])].map((x) => x.exerciseId));
  await write(() => db.tx(['workouts', 'meta', 'routines'], 'readwrite', async (st) => {
    st.workouts.put(w);
    if (opt.clearDraft) st.meta.delete('activeWorkout');
    if (w.routineId) {
      const r = await db.req(st.routines.get(w.routineId));
      if (r && (!r.lastPerformedAt || r.lastPerformedAt < w.startedAt)) { r.lastPerformedAt = w.startedAt; st.routines.put(r); }
    }
  }));
  if (opt.clearDraft) { pendingDraft = undefined; clearTimeout(draftTimer); }
  const count = await db.count('workouts');
  invalidate();
  setState({ workoutCount: count, routines: sortByOrder(await db.getAll('routines')) });
  await rebuildRecords(touched);
}

/** @param {string} id */
export async function deleteWorkout(id) {
  const w = await db.get('workouts', id);
  if (!w) return;
  await write(() => db.del('workouts', id));
  invalidate();
  setState({ workoutCount: await db.count('workouts') });
  await rebuildRecords(new Set(w.exercises.map((/** @type {any} */ x) => x.exerciseId)));
}

/** Rebuild derived records from scratch for the given exercises (null = all). @param {Set<string>|null} ids */
export async function rebuildRecords(ids = null) {
  const workouts = await allWorkouts();
  const by = sessionsByExercise(workouts, ids);
  const records = new Map(ids ? getState().records : []);
  const targets = ids ? [...ids] : [...by.keys()];
  await write(() => db.tx('records', 'readwrite', (st) => {
    if (!ids) st.records.clear();
    for (const exId of targets) {
      const entry = by.get(exId);
      if (!entry) { st.records.delete(exId); records.delete(exId); continue; }
      const rec = { exerciseId: exId, ...deriveRecords(entry.type, entry.sessions) };
      st.records.put(rec);
      records.set(exId, rec);
    }
  }));
  setState({ records });
}

/* ---------- exercises ---------- */

/** @param {any} ex */
export async function saveExercise(ex) {
  const now = Date.now();
  const e = { ...ex, nameLower: ex.name.trim().toLowerCase(), name: ex.name.trim(), updatedAt: now, createdAt: ex.createdAt || now };
  if (!e.isCustom) e.userModified = true;
  await write(() => db.put('exercises', e));
  const m = new Map(getState().exercises); m.set(e.id, e);
  setState({ exercises: m });
  return e;
}

/** Remember the notes of an exercise's latest session (offered next time). Does not mark seeds as user-modified.
 * @param {string} id @param {string} notes */
export async function setLastNotes(id, notes) {
  const cur = getState().exercises.get(id);
  if (!cur) return;
  const e = { ...cur, lastNotes: notes };
  await write(() => db.put('exercises', e));
  const m = new Map(getState().exercises); m.set(id, e);
  setState({ exercises: m });
}

/* ---------- routines and folders ---------- */

/** @param {any} r */
export async function saveRoutine(r) {
  const now = Date.now();
  const routine = { ...r, updatedAt: now, createdAt: r.createdAt || now };
  await write(() => db.put('routines', routine));
  setState({ routines: sortByOrder(upsert(getState().routines, routine)) });
  return routine;
}
/** @param {string} id */
export async function deleteRoutine(id) {
  await write(() => db.del('routines', id));
  setState({ routines: getState().routines.filter((/** @type {any} */ r) => r.id !== id) });
}
/** @param {any} f */
export async function saveFolder(f) {
  await write(() => db.put('folders', f));
  setState({ folders: sortByOrder(upsert(getState().folders, f)) });
}
/** Delete a folder; its routines move to "no folder". @param {string} id */
export async function deleteFolder(id) {
  const moved = getState().routines.filter((/** @type {any} */ r) => r.folderId === id).map((/** @type {any} */ r) => ({ ...r, folderId: null, updatedAt: Date.now() }));
  await write(() => db.tx(['folders', 'routines'], 'readwrite', (st) => {
    st.folders.delete(id);
    for (const r of moved) st.routines.put(r);
  }));
  let routines = getState().routines;
  for (const r of moved) routines = upsert(routines, r);
  setState({ folders: getState().folders.filter((/** @type {any} */ f) => f.id !== id), routines: sortByOrder(routines) });
}
/** @param {any[]} folders */
export async function saveFolderOrder(folders) {
  const list = folders.map((f, i) => ({ ...f, order: i }));
  await write(() => db.tx('folders', 'readwrite', (st) => { for (const f of list) st.folders.put(f); }));
  setState({ folders: list });
}

/** @param {any[]} list @param {any} item */
function upsert(list, item) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item];
  const c = [...list]; c[i] = item; return c;
}

/* ---------- measurements ---------- */

/** @param {any} m */
export async function saveMeasurement(m) {
  await write(() => db.put('measurements', m));
  setState({ measurements: upsert(getState().measurements, m) });
}
/** @param {string} id */
export async function deleteMeasurement(id) {
  await write(() => db.del('measurements', id));
  setState({ measurements: getState().measurements.filter((/** @type {any} */ m) => m.id !== id) });
}

/* ---------- export / import ---------- */

export async function buildExport() {
  const data = await db.tx([...SOURCE_STORES, 'meta'], 'readonly', async (st) => {
    /** @type {Record<string, any>} */
    const out = {};
    for (const s of SOURCE_STORES) out[s] = await db.req(st[s].getAll());
    out.settings = (await db.req(st.meta.get('settings'))) || null;
    return out;
  });
  return { app: 'powr', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

export async function markBackedUp() {
  const t = Date.now();
  await setMeta('lastBackupAt', t);
  setState({ lastBackupAt: t });
}

/**
 * Import validated data. Stores a pre-import snapshot first (unless restoring that snapshot).
 * @param {{exercises:any[],folders:any[],routines:any[],workouts:any[],measurements:any[],settings:any}} data
 * @param {'merge'|'replace'} mode @param {{snapshot?:boolean}} [opt]
 */
export async function importData(data, mode, opt = { snapshot: true }) {
  await flushDraft();
  if (opt.snapshot !== false) {
    const snap = await buildExport();
    await write(() => db.put('meta', { takenAt: Date.now(), file: snap }, 'preImportSnapshot'));
  }
  const current = mode === 'merge' ? await db.tx(SOURCE_STORES, 'readonly', async (st) => {
    /** @type {Record<string, any[]>} */
    const out = {};
    for (const s of SOURCE_STORES) out[s] = await db.req(st[s].getAll());
    return out;
  }) : null;
  await write(() => db.tx([...SOURCE_STORES, 'meta', 'records'], 'readwrite', (st) => {
    for (const s of SOURCE_STORES) {
      const incoming = /** @type {any} */ (data)[s] || [];
      const items = current ? mergeById(current[s], incoming) : incoming;
      if (!current) st[s].clear();
      for (const it of items) st[s].put(it);
    }
    st.records.clear();
    if (mode === 'replace' && data.settings) st.meta.put(mergeSettings(data.settings), 'settings');
  }));
  allCache = null;
  await boot();
  invalidate();
  await rebuildRecords(null);
}

export async function restoreSnapshot() {
  const snap = await db.get('meta', 'preImportSnapshot');
  if (!snap) return false;
  const { validateExport } = await import('../domain/validate.js');
  const v = validateExport(snap.file);
  if (!v.ok) throw new Error(v.error);
  await importData(v.data, 'replace', { snapshot: false });
  return true;
}

/* ---------- error log (ring buffer, last 50) ---------- */

let errChain = Promise.resolve();
/** @param {{message:string, stack?:string, at:number}} entry */
export function logError(entry) {
  errChain = errChain.then(async () => {
    const list = (await db.get('meta', 'errorLog').catch(() => null)) || [];
    list.push(entry);
    while (list.length > 50) list.shift();
    await db.put('meta', list, 'errorLog');
  }).catch(() => {});
  return errChain;
}
export const getErrors = async () => (await db.get('meta', 'errorLog').catch(() => null)) || [];
export const clearErrors = () => db.del('meta', 'errorLog');
