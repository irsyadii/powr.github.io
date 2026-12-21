// @ts-check
import { epley } from './oneRm.js';
import { isCountable, setVolume } from './volume.js';

/** Records are DERIVED data: always recomputed from saved workouts, never authoritative.
 * Rules: completed sets only; warm-ups never count; drop and failure sets count;
 * a PR needs a value strictly greater than the previous best (ties are not PRs);
 * the first session of an exercise sets the baseline and is not a PR. */

/** @typedef {'heaviest'|'e1rm'|'setVolume'|'sessionVolume'|'mostReps'|'sessionReps'|'longestTime'|'longestDistance'} PrKind */

/** @type {Record<string, PrKind[]>} */
export const PR_KINDS_BY_TYPE = {
  weight_reps: ['heaviest', 'e1rm', 'setVolume', 'sessionVolume'],
  weighted_bodyweight: ['heaviest', 'e1rm', 'setVolume', 'sessionVolume'],
  bodyweight_reps: ['mostReps', 'sessionReps'],
  assisted_bodyweight: ['mostReps', 'sessionReps'],
  duration: ['longestTime'],
  distance_duration: ['longestDistance', 'longestTime'],
};

const SESSION_KINDS = new Set(['sessionVolume', 'sessionReps']);
const WEIGHT_TYPES = new Set(['weight_reps', 'weighted_bodyweight']);

/** @param {string} type @returns {PrKind[]} */
export function prKindsFor(type) { return PR_KINDS_BY_TYPE[type] || []; }

/** Value of a set for a set-level kind, or null. @param {PrKind} kind @param {any} s */
export function setValue(kind, s) {
  const reps = typeof s.reps === 'number' && s.reps > 0 ? s.reps : 0;
  switch (kind) {
    case 'heaviest': return reps > 0 && typeof s.weightKg === 'number' && s.weightKg > 0 ? s.weightKg : null;
    case 'e1rm': return reps > 0 && typeof s.weightKg === 'number' ? epley(s.weightKg, reps) : null;
    case 'setVolume': { const v = setVolume(s); return v > 0 ? v : null; }
    case 'mostReps': return reps > 0 ? reps : null;
    case 'longestTime': return typeof s.durationSec === 'number' && s.durationSec > 0 ? s.durationSec : null;
    case 'longestDistance': return typeof s.distanceM === 'number' && s.distanceM > 0 ? s.distanceM : null;
    default: return null;
  }
}

/** Session totals. @param {PrKind} kind @param {any[]} sets */
function sessionValue(kind, sets) {
  let t = 0;
  for (const s of sets) {
    if (!isCountable(s)) continue;
    if (kind === 'sessionVolume') t += setVolume(s);
    else if (kind === 'sessionReps') t += typeof s.reps === 'number' && s.reps > 0 ? s.reps : 0;
  }
  return t > 0 ? t : null;
}

/** Best value of each kind within one session's sets.
 * @param {string} type @param {any[]} sets
 * @returns {Partial<Record<PrKind,{value:number,setId:string|null}>>} */
export function sessionBests(type, sets) {
  /** @type {any} */
  const out = {};
  for (const kind of prKindsFor(type)) {
    if (SESSION_KINDS.has(kind)) {
      const v = sessionValue(kind, sets);
      if (v != null) out[kind] = { value: v, setId: null };
      continue;
    }
    for (const s of sets) {
      if (!isCountable(s)) continue;
      const v = setValue(kind, s);
      if (v != null && (!out[kind] || v > out[kind].value)) out[kind] = { value: v, setId: s.id ?? null };
    }
  }
  return out;
}

/**
 * @typedef {{workoutId:string, at:number, sets:any[]}} Session
 * @typedef {{value:number, workoutId:string, setId:string|null, at:number}} Best
 * @typedef {{
 *   type:string, best:Partial<Record<PrKind,Best>>, setRecords:Record<string,{weightKg:number,workoutId:string,setId:string|null,at:number}>,
 *   prs:{workoutId:string,setId:string|null,kind:PrKind,value:number,at:number}[],
 *   sessionCount:number, lastPerformedAt:number|null, last:{workoutId:string,at:number,sets:any[]}|null
 * }} ExerciseRecord
 */

/** @param {string} type @returns {ExerciseRecord} */
export function emptyRecord(type) {
  return { type, best: {}, setRecords: {}, prs: [], sessionCount: 0, lastPerformedAt: null, last: null };
}

/** Derive all records for one exercise from its sessions (any order).
 * @param {string} type @param {Session[]} sessions @returns {ExerciseRecord} */
export function deriveRecords(type, sessions) {
  const rec = emptyRecord(type);
  const sorted = [...sessions].filter((s) => s.sets.some((x) => x.done))
    .sort((a, b) => a.at - b.at || (a.workoutId < b.workoutId ? -1 : 1));
  for (const sess of sorted) {
    const bests = sessionBests(type, sess.sets);
    const baseline = rec.sessionCount === 0;
    for (const [kind, b] of Object.entries(bests)) {
      const k = /** @type {PrKind} */ (kind);
      const prev = rec.best[k];
      if (!prev || b.value > prev.value) {
        if (!baseline) rec.prs.push({ workoutId: sess.workoutId, setId: b.setId, kind: k, value: b.value, at: sess.at });
        rec.best[k] = { value: b.value, workoutId: sess.workoutId, setId: b.setId, at: sess.at };
      }
    }
    if (WEIGHT_TYPES.has(type)) {
      for (const s of sess.sets) {
        if (!isCountable(s) || !(s.reps > 0) || !(s.weightKg > 0)) continue;
        const cur = rec.setRecords[s.reps];
        if (!cur || s.weightKg > cur.weightKg) rec.setRecords[s.reps] = { weightKg: s.weightKg, workoutId: sess.workoutId, setId: s.id ?? null, at: sess.at };
      }
    }
    rec.sessionCount++;
    rec.lastPerformedAt = sess.at;
    rec.last = { workoutId: sess.workoutId, at: sess.at, sets: sess.sets.filter((x) => x.done).map(slimSet) };
  }
  return rec;
}

/** @param {any} s */
function slimSet(s) {
  /** @type {any} */
  const o = { type: s.type };
  for (const k of ['weightKg', 'reps', 'durationSec', 'distanceM', 'rpe']) if (s[k] != null) o[k] = s[k];
  return o;
}

/** Live PR check when a set is completed.
 * Compares against saved history plus the other completed sets of this exercise in the current workout.
 * @param {string} type @param {ExerciseRecord|null} rec saved-history record (may be null for a new exercise)
 * @param {any[]} otherSets other sets of this exercise in the current workout
 * @param {any} set the set just completed
 * @returns {{kind:PrKind,value:number}[]} */
export function livePRs(type, rec, otherSets, set) {
  if (!rec || rec.sessionCount === 0 || !isCountable(set)) return [];
  const others = otherSets.filter((s) => s !== set && s.id !== set.id && isCountable(s));
  /** @type {{kind:PrKind,value:number}[]} */
  const out = [];
  for (const kind of prKindsFor(type)) {
    const hist = rec.best[kind]?.value ?? 0;
    if (SESSION_KINDS.has(kind)) {
      const before = sessionValue(kind, others) ?? 0;
      const after = sessionValue(kind, [...others, set]) ?? 0;
      if (before <= hist && after > hist) out.push({ kind, value: after });
      continue;
    }
    const v = setValue(kind, set);
    if (v == null) continue;
    let prev = hist;
    for (const o of others) { const ov = setValue(kind, o); if (ov != null && ov > prev) prev = ov; }
    if (v > prev) out.push({ kind, value: v });
  }
  return out;
}

/** PRs this (unsaved) workout currently holds for one exercise. Used for row badges.
 * @param {string} type @param {ExerciseRecord|null} rec @param {any[]} sets */
export function currentSessionPRs(type, rec, sets) {
  if (!rec || rec.sessionCount === 0) return [];
  const bests = sessionBests(type, sets);
  /** @type {{kind:PrKind,value:number,setId:string|null}[]} */
  const out = [];
  for (const [kind, b] of Object.entries(bests)) {
    const k = /** @type {PrKind} */ (kind);
    const hist = rec.best[k]?.value ?? 0;
    if (b.value > hist) out.push({ kind: k, value: b.value, setId: b.setId });
  }
  return out;
}

/** Group workouts into per-exercise sessions. @param {any[]} workouts @param {Set<string>|null} only
 * @returns {Map<string,{type:string,sessions:Session[]}>} */
export function sessionsByExercise(workouts, only = null) {
  /** @type {Map<string,{type:string,sessions:Session[]}>} */
  const map = new Map();
  for (const w of workouts) {
    /** @type {Map<string,Session>} */
    const local = new Map();
    for (const ex of w.exercises || []) {
      if (only && !only.has(ex.exerciseId)) continue;
      let entry = map.get(ex.exerciseId);
      if (!entry) { entry = { type: ex.typeSnapshot, sessions: [] }; map.set(ex.exerciseId, entry); }
      entry.type = ex.typeSnapshot || entry.type;
      let sess = local.get(ex.exerciseId);
      if (!sess) { sess = { workoutId: w.id, at: w.startedAt, sets: [] }; local.set(ex.exerciseId, sess); entry.sessions.push(sess); }
      sess.sets.push(...(ex.sets || []));
    }
  }
  return map;
}
