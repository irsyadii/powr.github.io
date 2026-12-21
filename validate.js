// @ts-check
/** Hand-written validator for POWR export files. Builds clean objects from a whitelist of fields,
 * so unknown keys (including prototype-pollution keys) never reach the database. */
import { TYPES } from './seed.js';

export const SCHEMA_VERSION = 1;
export const LIMITS = { items: 100000, exercisesPerWorkout: 100, setsPerExercise: 100, str: 300, text: 10000, tags: 30, secondary: 20 };
const SET_TYPES = new Set(['normal', 'warmup', 'drop', 'failure']);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

class Bad extends Error {}

/** Find hostile keys anywhere in the raw parsed JSON. @param {any} v */
export function findHostileKeys(v, depth = 0, path = '$', out = /** @type {string[]} */ ([])) {
  if (out.length > 5 || depth > 12 || v === null || typeof v !== 'object') return out;
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k)) out.push(`${path}.${k}`);
    else findHostileKeys(v[k], depth + 1, `${path}.${k}`, out);
  }
  return out;
}

const isObj = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** @param {any} v @param {string} p */
function str(v, p, max = LIMITS.str, optional = false) {
  if (v == null && optional) return undefined;
  if (typeof v !== 'string') throw new Bad(`${p} must be text`);
  if (v.length > max) throw new Bad(`${p} is too long`);
  return v;
}
/** @param {any} v @param {string} p */
function num(v, p, optional = false, { min = -Infinity, max = Infinity } = {}) {
  if (v == null && optional) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Bad(`${p} must be a number`);
  if (v < min || v > max) throw new Bad(`${p} is out of range`);
  return v;
}
/** @param {any} v @param {string} p */
function bool(v, p, dflt = false) {
  if (v == null) return dflt;
  if (typeof v !== 'boolean') throw new Bad(`${p} must be true or false`);
  return v;
}
/** @param {any} v @param {string} p @param {number} max */
function arr(v, p, max) {
  if (!Array.isArray(v)) throw new Bad(`${p} must be a list`);
  if (v.length > max) throw new Bad(`${p} has too many items`);
  return v;
}
/** @param {any} v @param {string} p */
function id(v, p) {
  const s = str(v, p, 64);
  if (!s || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Bad(`${p} is not a valid id`);
  return s;
}
/** @param {any} v @param {string} p */
function nullableNum(v, p, opts = {}) { return v === null ? null : num(v, p, true, opts) ?? null; }
/** @param {Record<string, any>} o */
function strip(o) { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; }

const MAX_W = 2000; // kg; generous upper bound for any set
const T_MIN = 0, T_MAX = 8.64e15;

/** @param {any} e @param {string} p */
export function cleanExercise(e, p) {
  if (!isObj(e)) throw new Bad(`${p} must be an object`);
  const name = str(e.name, `${p}.name`, 200).trim();
  if (!name) throw new Bad(`${p}.name is empty`);
  const type = str(e.type, `${p}.type`);
  if (!TYPES.includes(type)) throw new Bad(`${p}.type is unknown`);
  return strip({
    id: id(e.id, `${p}.id`), name, nameLower: name.toLowerCase(), type,
    primaryMuscle: str(e.primaryMuscle, `${p}.primaryMuscle`, 60),
    secondary: arr(e.secondary ?? [], `${p}.secondary`, LIMITS.secondary).map((s, i) => str(s, `${p}.secondary[${i}]`, 60)),
    equipment: str(e.equipment, `${p}.equipment`, 60),
    isCustom: bool(e.isCustom, `${p}.isCustom`), seedId: str(e.seedId, `${p}.seedId`, 80, true),
    userModified: bool(e.userModified, `${p}.userModified`), archived: bool(e.archived, `${p}.archived`),
    notes: str(e.notes ?? '', `${p}.notes`, LIMITS.text),
    lastNotes: str(e.lastNotes, `${p}.lastNotes`, LIMITS.text, true),
    restSec: nullableNum(e.restSec ?? null, `${p}.restSec`, { min: 0, max: 3600 }),
    createdAt: num(e.createdAt, `${p}.createdAt`, false, { min: T_MIN, max: T_MAX }),
    updatedAt: num(e.updatedAt, `${p}.updatedAt`, false, { min: T_MIN, max: T_MAX }),
  });
}

/** @param {any} f @param {string} p */
export function cleanFolder(f, p) {
  if (!isObj(f)) throw new Bad(`${p} must be an object`);
  return { id: id(f.id, `${p}.id`), name: str(f.name, `${p}.name`, 200), order: num(f.order ?? 0, `${p}.order`) };
}

/** @param {any} s @param {string} p */
function cleanTargetSet(s, p) {
  if (!isObj(s)) throw new Bad(`${p} must be an object`);
  const type = str(s.type ?? 'normal', `${p}.type`);
  if (!SET_TYPES.has(type)) throw new Bad(`${p}.type is unknown`);
  return strip({
    type,
    targetWeightKg: num(s.targetWeightKg, `${p}.targetWeightKg`, true, { min: 0, max: MAX_W }),
    repsMin: num(s.repsMin, `${p}.repsMin`, true, { min: 0, max: 10000 }),
    repsMax: num(s.repsMax, `${p}.repsMax`, true, { min: 0, max: 10000 }),
    durationSec: num(s.durationSec, `${p}.durationSec`, true, { min: 0, max: 360000 }),
    distanceM: num(s.distanceM, `${p}.distanceM`, true, { min: 0, max: 1e7 }),
  });
}

/** @param {any} r @param {string} p */
export function cleanRoutine(r, p) {
  if (!isObj(r)) throw new Bad(`${p} must be an object`);
  return strip({
    id: id(r.id, `${p}.id`), folderId: r.folderId == null ? null : id(r.folderId, `${p}.folderId`),
    name: str(r.name, `${p}.name`, 200), notes: str(r.notes ?? '', `${p}.notes`, LIMITS.text),
    order: num(r.order ?? 0, `${p}.order`),
    createdAt: num(r.createdAt, `${p}.createdAt`, false, { min: T_MIN, max: T_MAX }),
    updatedAt: num(r.updatedAt, `${p}.updatedAt`, false, { min: T_MIN, max: T_MAX }),
    lastPerformedAt: num(r.lastPerformedAt, `${p}.lastPerformedAt`, true, { min: T_MIN, max: T_MAX }),
    exercises: arr(r.exercises ?? [], `${p}.exercises`, LIMITS.exercisesPerWorkout).map((x, i) => {
      const q = `${p}.exercises[${i}]`;
      if (!isObj(x)) throw new Bad(`${q} must be an object`);
      return {
        exerciseId: id(x.exerciseId, `${q}.exerciseId`), notes: str(x.notes ?? '', `${q}.notes`, LIMITS.text),
        restSec: nullableNum(x.restSec ?? null, `${q}.restSec`, { min: 0, max: 3600 }),
        supersetGroup: x.supersetGroup == null ? null : str(x.supersetGroup, `${q}.supersetGroup`, 64),
        sets: arr(x.sets ?? [], `${q}.sets`, LIMITS.setsPerExercise).map((s, j) => cleanTargetSet(s, `${q}.sets[${j}]`)),
      };
    }),
  });
}

/** @param {any} s @param {string} p */
function cleanSet(s, p) {
  if (!isObj(s)) throw new Bad(`${p} must be an object`);
  const type = str(s.type ?? 'normal', `${p}.type`);
  if (!SET_TYPES.has(type)) throw new Bad(`${p}.type is unknown`);
  return strip({
    id: id(s.id, `${p}.id`), type,
    weightKg: num(s.weightKg, `${p}.weightKg`, true, { min: 0, max: MAX_W }),
    reps: num(s.reps, `${p}.reps`, true, { min: 0, max: 10000 }),
    durationSec: num(s.durationSec, `${p}.durationSec`, true, { min: 0, max: 360000 }),
    distanceM: num(s.distanceM, `${p}.distanceM`, true, { min: 0, max: 1e7 }),
    rpe: num(s.rpe, `${p}.rpe`, true, { min: 1, max: 10 }),
    done: bool(s.done, `${p}.done`),
    completedAt: num(s.completedAt, `${p}.completedAt`, true, { min: T_MIN, max: T_MAX }),
  });
}

/** @param {any} w @param {string} p */
export function cleanWorkout(w, p) {
  if (!isObj(w)) throw new Bad(`${p} must be an object`);
  const startedAt = num(w.startedAt, `${p}.startedAt`, false, { min: T_MIN, max: T_MAX });
  const endedAt = num(w.endedAt, `${p}.endedAt`, false, { min: T_MIN, max: T_MAX });
  return {
    id: id(w.id, `${p}.id`), name: str(w.name, `${p}.name`, 200),
    routineId: w.routineId == null ? null : id(w.routineId, `${p}.routineId`),
    startedAt, endedAt,
    tzOffsetMin: num(w.tzOffsetMin ?? 0, `${p}.tzOffsetMin`, false, { min: -900, max: 900 }),
    durationSec: num(w.durationSec, `${p}.durationSec`, false, { min: 0, max: 7 * 86400 }),
    notes: str(w.notes ?? '', `${p}.notes`, LIMITS.text),
    tags: arr(w.tags ?? [], `${p}.tags`, LIMITS.tags).map((t, i) => str(t, `${p}.tags[${i}]`, 60)),
    createdAt: num(w.createdAt, `${p}.createdAt`, false, { min: T_MIN, max: T_MAX }),
    updatedAt: num(w.updatedAt, `${p}.updatedAt`, false, { min: T_MIN, max: T_MAX }),
    exercises: arr(w.exercises ?? [], `${p}.exercises`, LIMITS.exercisesPerWorkout).map((x, i) => {
      const q = `${p}.exercises[${i}]`;
      if (!isObj(x)) throw new Bad(`${q} must be an object`);
      const typeSnapshot = str(x.typeSnapshot, `${q}.typeSnapshot`);
      if (!TYPES.includes(typeSnapshot)) throw new Bad(`${q}.typeSnapshot is unknown`);
      return {
        id: id(x.id, `${q}.id`), exerciseId: id(x.exerciseId, `${q}.exerciseId`),
        nameSnapshot: str(x.nameSnapshot, `${q}.nameSnapshot`, 200), typeSnapshot,
        notes: str(x.notes ?? '', `${q}.notes`, LIMITS.text),
        restSec: nullableNum(x.restSec ?? null, `${q}.restSec`, { min: 0, max: 3600 }),
        supersetGroup: x.supersetGroup == null ? null : str(x.supersetGroup, `${q}.supersetGroup`, 64),
        sets: arr(x.sets ?? [], `${q}.sets`, LIMITS.setsPerExercise).map((s, j) => cleanSet(s, `${q}.sets[${j}]`)),
      };
    }),
  };
}

/** @param {any} m @param {string} p */
export function cleanMeasurement(m, p) {
  if (!isObj(m)) throw new Bad(`${p} must be an object`);
  const date = str(m.date, `${p}.date`, 10);
  if (!DAY_RE.test(date)) throw new Bad(`${p}.date must be YYYY-MM-DD`);
  return {
    id: id(m.id, `${p}.id`), date, kind: str(m.kind, `${p}.kind`, 40),
    value: num(m.value, `${p}.value`, false, { min: 0, max: 100000 }),
    createdAt: num(m.createdAt, `${p}.createdAt`, false, { min: T_MIN, max: T_MAX }),
  };
}

/** Upgrade an older export to the current schema (stepwise). @param {any} obj */
export function migrateExport(obj) {
  let v = obj.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Bad('Unknown export version');
  if (v > SCHEMA_VERSION) throw new Bad('This backup was made by a newer version of POWR. Update the app first.');
  // Future: while (v < SCHEMA_VERSION) { obj = STEPS[v](obj); v++; }
  return obj;
}

/**
 * Validate a parsed export file.
 * @param {any} raw
 * @returns {{ok:true, data:{exercises:any[],folders:any[],routines:any[],workouts:any[],measurements:any[],settings:Record<string,any>|null}, counts:Record<string,number>} | {ok:false, error:string}}
 */
export function validateExport(raw) {
  try {
    if (!isObj(raw)) throw new Bad('Not a POWR backup file');
    const hostile = findHostileKeys(raw);
    if (hostile.length) throw new Bad(`Rejected unsafe key at ${hostile[0]}`);
    if (raw.app !== 'powr') throw new Bad('Not a POWR backup file');
    const obj = migrateExport(raw);
    const d = obj.data;
    if (!isObj(d)) throw new Bad('Backup has no data');
    /** @param {string} key @param {(x:any,p:string)=>any} fn */
    const list = (key, fn) => {
      const items = arr(d[key] ?? [], `data.${key}`, LIMITS.items).map((x, i) => fn(x, `${key}[${i}]`));
      const ids = new Set();
      for (const x of items) { if (ids.has(x.id)) throw new Bad(`${key} has duplicate id ${x.id}`); ids.add(x.id); }
      return items;
    };
    const data = {
      exercises: list('exercises', cleanExercise),
      folders: list('folders', cleanFolder),
      routines: list('routines', cleanRoutine),
      workouts: list('workouts', cleanWorkout),
      measurements: list('measurements', cleanMeasurement),
      settings: isObj(d.settings) ? JSON.parse(JSON.stringify(d.settings)) : null,
    };
    // Referential check: every exercise used in a workout or routine must exist.
    const exIds = new Set(data.exercises.map((e) => e.id));
    for (const w of data.workouts) for (const x of w.exercises) if (!exIds.has(x.exerciseId)) throw new Bad(`Workout ${w.id} uses a missing exercise`);
    for (const r of data.routines) for (const x of r.exercises) if (!exIds.has(x.exerciseId)) throw new Bad(`Routine ${r.id} uses a missing exercise`);
    const counts = Object.fromEntries(['exercises', 'folders', 'routines', 'workouts', 'measurements'].map((k) => [k, /** @type {any} */ (data)[k].length]));
    return { ok: true, data, counts };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    return { ok: false, error: 'Backup file could not be read' };
  }
}

/** Merge by id; the newer updatedAt wins (ties keep the existing item).
 * @template {{id:string, updatedAt?:number}} T @param {T[]} existing @param {T[]} incoming @returns {T[]} */
export function mergeById(existing, incoming) {
  const map = new Map(existing.map((x) => [x.id, x]));
  for (const x of incoming) {
    const cur = map.get(x.id);
    if (!cur || (x.updatedAt ?? 0) > (cur.updatedAt ?? 0)) map.set(x.id, x);
  }
  return [...map.values()];
}
