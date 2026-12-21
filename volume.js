// @ts-check
/** Volume = Σ(weightKg × reps) over completed, non-warm-up sets of weight_reps and weighted_bodyweight. */

export const VOLUME_TYPES = new Set(['weight_reps', 'weighted_bodyweight']);

/** @param {{done?:boolean,type?:string}} set */
export function isCountable(set) {
  return !!set && set.done === true && set.type !== 'warmup';
}

/** @param {any} set */
export function setVolume(set) {
  const w = set.weightKg, r = set.reps;
  if (typeof w !== 'number' || typeof r !== 'number' || !(w > 0) || !(r > 0)) return 0;
  return w * r;
}

/** @param {string} type @param {any[]} sets */
export function exerciseVolume(type, sets) {
  if (!VOLUME_TYPES.has(type)) return 0;
  let v = 0;
  for (const s of sets) if (isCountable(s)) v += setVolume(s);
  return v;
}

/** @param {{exercises:any[]}} workout */
export function workoutVolume(workout) {
  let v = 0;
  for (const ex of workout.exercises || []) v += exerciseVolume(ex.typeSnapshot, ex.sets || []);
  return v;
}

/** Completed sets (warm-ups included: they were performed). @param {{exercises:any[]}} workout */
export function doneSetCount(workout) {
  let n = 0;
  for (const ex of workout.exercises || []) for (const s of ex.sets || []) if (s.done) n++;
  return n;
}
