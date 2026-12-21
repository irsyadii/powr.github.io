// @ts-check
/** Pure helpers that build and transform workout drafts. No DOM, no IndexedDB. */
import { deviceOffsetMin } from './time.js';

/** @typedef {{id:string,type:'normal'|'warmup'|'drop'|'failure',weightKg?:number,reps?:number,durationSec?:number,distanceM?:number,rpe?:number,done:boolean,completedAt?:number,targetRepsMin?:number,targetRepsMax?:number}} DraftSet */
/** @typedef {{id:string,exerciseId:string,nameSnapshot:string,typeSnapshot:string,notes:string,restSec:number|null,supersetGroup:string|null,sets:DraftSet[]}} DraftExercise */

/** @param {() => string} uuid @param {{name?:string, routineId?:string|null, now?:number}} o */
export function newDraft(uuid, o = {}) {
  const now = o.now ?? Date.now();
  return {
    id: uuid(), name: o.name || defaultName(now), routineId: o.routineId ?? null, startedAt: now,
    tzOffsetMin: deviceOffsetMin(now), notes: '', tags: [], exercises: /** @type {DraftExercise[]} */ ([]),
    timer: null, routineSnapshot: null,
  };
}

/** "Morning Workout" etc. by local hour. @param {number} ms */
export function defaultName(ms) {
  const h = new Date(ms).getHours();
  if (h < 5) return 'Night Workout';
  if (h < 12) return 'Morning Workout';
  if (h < 17) return 'Afternoon Workout';
  if (h < 21) return 'Evening Workout';
  return 'Night Workout';
}

/** @param {() => string} uuid @param {any} exercise library exercise @param {number} defaultRestSec @param {any} [lastNotes] */
export function exerciseInstance(uuid, exercise, defaultRestSec, lastNotes = '') {
  return {
    id: uuid(), exerciseId: exercise.id, nameSnapshot: exercise.name, typeSnapshot: exercise.type,
    notes: lastNotes || '', restSec: exercise.restSec ?? defaultRestSec, supersetGroup: null,
    sets: [/** @type {DraftSet} */ ({ id: uuid(), type: 'normal', done: false })],
  };
}

/** New set pre-filled from the previous set in the exercise (values only, never done). @param {() => string} uuid @param {DraftExercise} ex */
export function nextSet(uuid, ex) {
  const prev = ex.sets[ex.sets.length - 1];
  /** @type {DraftSet} */
  const s = { id: uuid(), type: 'normal', done: false };
  if (prev) {
    for (const k of /** @type {const} */ (['weightKg', 'reps', 'durationSec', 'distanceM', 'targetRepsMin', 'targetRepsMax'])) if (prev[k] != null) /** @type {any} */ (s)[k] = prev[k];
    if (prev.type === 'drop') s.type = 'drop';
  }
  return s;
}

/** Is the set complete enough to be checked? @param {string} type @param {DraftSet} s @returns {null|'reps'|'repsFailure'|'time'|'distance'} problem */
export function checkProblem(type, s) {
  switch (type) {
    case 'duration': return s.durationSec && s.durationSec > 0 ? null : 'time';
    case 'distance_duration': return (s.distanceM && s.distanceM > 0) || (s.durationSec && s.durationSec > 0) ? null : 'distance';
    default:
      if (!(typeof s.reps === 'number' && s.reps > 0)) return s.type === 'failure' ? 'repsFailure' : 'reps';
      return null;
  }
}

/** Members of the superset containing exercise index i (indices, in order). @param {DraftExercise[]} exs @param {number} i */
export function supersetMembers(exs, i) {
  const g = exs[i]?.supersetGroup;
  if (!g) return [i];
  return exs.map((e, j) => (e.supersetGroup === g ? j : -1)).filter((j) => j >= 0);
}

/**
 * Should checking set `setIndex` of exercise `exIndex` start the rest timer? Returns seconds or 0.
 * Rules: timer Off → 0; next set in the same exercise is a drop set → 0; in a superset only the last
 * member's completion starts it (using that member's rest).
 * @param {DraftExercise[]} exs @param {number} exIndex @param {number} setIndex
 */
export function restAfterCheck(exs, exIndex, setIndex) {
  const ex = exs[exIndex];
  const next = ex.sets[setIndex + 1];
  if (next && next.type === 'drop') return 0;
  const members = supersetMembers(exs, exIndex);
  if (members.length > 1 && members[members.length - 1] !== exIndex) return 0;
  return ex.restSec && ex.restSec > 0 ? ex.restSec : 0;
}

/** Link exercise i with i+1 into one superset group. @param {() => string} uuid @param {DraftExercise[]} exs @param {number} i */
export function supersetWithNext(uuid, exs, i) {
  if (i < 0 || i >= exs.length - 1) return exs;
  const a = exs[i], b = exs[i + 1];
  const g = a.supersetGroup || b.supersetGroup || uuid();
  const old = b.supersetGroup;
  return exs.map((e, j) => (j === i || j === i + 1 || (old && e.supersetGroup === old) ? { ...e, supersetGroup: g } : e));
}

/** Remove exercise i from its superset; groups of one are dissolved. @param {DraftExercise[]} exs @param {number} i */
export function removeFromSuperset(exs, i) {
  const out = exs.map((e, j) => (j === i ? { ...e, supersetGroup: null } : e));
  return normaliseSupersets(out);
}

/** Dissolve singleton or non-contiguous groups. @param {DraftExercise[]} exs */
export function normaliseSupersets(exs) {
  /** @type {Map<string, number[]>} */
  const pos = new Map();
  exs.forEach((e, i) => { if (e.supersetGroup) pos.set(e.supersetGroup, [...(pos.get(e.supersetGroup) || []), i]); });
  return exs.map((e) => {
    const p = e.supersetGroup ? pos.get(e.supersetGroup) : null;
    if (!p) return e;
    const contiguous = p.every((v, k) => k === 0 || v === p[k - 1] + 1);
    return p.length < 2 || !contiguous ? { ...e, supersetGroup: null } : e;
  });
}

/** Move exercise from i by delta (±1). @param {DraftExercise[]} exs @param {number} i @param {number} delta */
export function moveExercise(exs, i, delta) {
  const j = i + delta;
  if (j < 0 || j >= exs.length) return exs;
  const out = [...exs];
  [out[i], out[j]] = [out[j], out[i]];
  return normaliseSupersets(out);
}

/** Count unchecked sets. @param {{exercises:DraftExercise[]}} d */
export const uncheckedCount = (d) => d.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
/** @param {{exercises:DraftExercise[]}} d */
export const doneCount = (d) => d.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

/** Mark unchecked sets done where they have valid values; drop the rest. @param {any} d @param {number} now */
export function completeAll(d, now) {
  return {
    ...d,
    exercises: d.exercises.map((/** @type {DraftExercise} */ e) => ({
      ...e,
      sets: e.sets.map((s) => (s.done ? s : checkProblem(e.typeSnapshot, s) ? null : { ...s, done: true, completedAt: now })).filter(Boolean),
    })).filter((/** @type {DraftExercise} */ e) => e.sets.length > 0),
  };
}

/** @param {any} d */
export function discardUnchecked(d) {
  return {
    ...d,
    exercises: d.exercises.map((/** @type {DraftExercise} */ e) => ({ ...e, sets: e.sets.filter((s) => s.done) }))
      .filter((/** @type {DraftExercise} */ e) => e.sets.length > 0),
  };
}

/** Clean a set for saving. @param {DraftSet} s */
export function cleanSet(s) {
  /** @type {any} */
  const o = { id: s.id, type: s.type, done: !!s.done };
  for (const k of ['weightKg', 'reps', 'durationSec', 'distanceM', 'rpe', 'completedAt']) if (typeof (/** @type {any} */ (s))[k] === 'number') o[k] = /** @type {any} */ (s)[k];
  return o;
}

/** Turn a draft into a saved workout record. @param {any} d @param {{name:string, startedAt:number, durationSec:number, notes:string, tags:string[], now:number}} f */
export function toWorkout(d, f) {
  return {
    id: d.id, name: f.name, routineId: d.routineId ?? null, startedAt: f.startedAt, endedAt: f.startedAt + f.durationSec * 1000,
    tzOffsetMin: deviceOffsetMin(f.startedAt), durationSec: f.durationSec, notes: f.notes, tags: f.tags,
    createdAt: d.createdAt || f.now, updatedAt: f.now,
    exercises: d.exercises.map((/** @type {DraftExercise} */ e) => ({
      id: e.id, exerciseId: e.exerciseId, nameSnapshot: e.nameSnapshot, typeSnapshot: e.typeSnapshot, notes: e.notes || '',
      restSec: e.restSec ?? null, supersetGroup: e.supersetGroup ?? null, sets: e.sets.map(cleanSet),
    })),
  };
}

/** Draft pre-filled from a saved workout ("Repeat workout"): same exercises and values, nothing completed.
 * @param {() => string} uuid @param {any} w */
export function draftFromWorkout(uuid, w) {
  const d = newDraft(uuid, { name: w.name, routineId: w.routineId ?? null });
  const groups = new Map();
  d.exercises = w.exercises.map((/** @type {any} */ e) => ({
    id: uuid(), exerciseId: e.exerciseId, nameSnapshot: e.nameSnapshot, typeSnapshot: e.typeSnapshot, notes: e.notes || '',
    restSec: e.restSec ?? null,
    supersetGroup: e.supersetGroup ? (groups.get(e.supersetGroup) || groups.set(e.supersetGroup, uuid()).get(e.supersetGroup)) : null,
    sets: e.sets.map((/** @type {any} */ s) => ({ ...cleanSet(s), id: uuid(), done: false, completedAt: undefined })),
  }));
  return d;
}

/** Draft from a routine. @param {() => string} uuid @param {any} r @param {Map<string, any>} library @param {number} defaultRestSec */
export function draftFromRoutine(uuid, r, library, defaultRestSec) {
  const d = newDraft(uuid, { name: r.name, routineId: r.id });
  const groups = new Map();
  d.exercises = r.exercises.filter((/** @type {any} */ x) => library.has(x.exerciseId)).map((/** @type {any} */ x) => {
    const ex = library.get(x.exerciseId);
    return {
      id: uuid(), exerciseId: ex.id, nameSnapshot: ex.name, typeSnapshot: ex.type, notes: x.notes || '',
      restSec: x.restSec ?? ex.restSec ?? defaultRestSec,
      supersetGroup: x.supersetGroup ? (groups.get(x.supersetGroup) || groups.set(x.supersetGroup, uuid()).get(x.supersetGroup)) : null,
      sets: (x.sets.length ? x.sets : [{ type: 'normal' }]).map((/** @type {any} */ s) => {
        /** @type {any} */
        const o = { id: uuid(), type: s.type || 'normal', done: false };
        if (s.targetWeightKg != null) o.weightKg = s.targetWeightKg;
        if (s.repsMin != null && s.repsMax != null && s.repsMin !== s.repsMax) { o.targetRepsMin = s.repsMin; o.targetRepsMax = s.repsMax; }
        else if (s.repsMax != null || s.repsMin != null) o.reps = s.repsMax ?? s.repsMin;
        if (s.durationSec != null) o.durationSec = s.durationSec;
        if (s.distanceM != null) o.distanceM = s.distanceM;
        return o;
      }),
    };
  });
  d.routineSnapshot = r.exercises.map((/** @type {any} */ x) => ({ exerciseId: x.exerciseId, sets: x.sets.length }));
  return d;
}

/** Did exercises or set counts change versus the routine the draft started from? @param {any} d */
export function routineChanged(d) {
  if (!d.routineSnapshot) return false;
  const now = d.exercises.map((/** @type {DraftExercise} */ e) => ({ exerciseId: e.exerciseId, sets: e.sets.length }));
  return JSON.stringify(now) !== JSON.stringify(d.routineSnapshot);
}

/** Build routine exercises from a workout/draft. @param {any} w */
export function routineExercisesFrom(w) {
  return w.exercises.map((/** @type {any} */ e) => ({
    exerciseId: e.exerciseId, notes: e.notes || '', restSec: e.restSec ?? null, supersetGroup: e.supersetGroup ?? null,
    sets: e.sets.map((/** @type {any} */ s) => {
      /** @type {any} */
      const o = { type: s.type || 'normal' };
      if (s.weightKg != null) o.targetWeightKg = s.weightKg;
      if (s.targetRepsMin != null) { o.repsMin = s.targetRepsMin; o.repsMax = s.targetRepsMax; }
      else if (s.reps != null) { o.repsMin = s.reps; o.repsMax = s.reps; }
      if (s.durationSec != null) o.durationSec = s.durationSec;
      if (s.distanceM != null) o.distanceM = s.distanceM;
      return o;
    }),
  }));
}
