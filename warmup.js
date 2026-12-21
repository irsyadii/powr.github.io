// @ts-check
import { nearestLoadable } from './plates.js';

/** A warm-up step: pct null means "empty bar". */
/** @typedef {{pct:number|null, reps:number}} WarmupStep */

/** @type {WarmupStep[]} */
export const DEFAULT_LADDER = [
  { pct: null, reps: 10 },
  { pct: 50, reps: 5 },
  { pct: 70, reps: 3 },
  { pct: 85, reps: 1 },
];

/**
 * Warm-up sets for a working weight, in the user's unit.
 * Each weight is rounded to the nearest loadable weight (ties round down); steps that would reach the working
 * weight, or repeat the previous step's weight, are dropped.
 * @param {number} working @param {number} bar @param {number[]} plates @param {WarmupStep[]} ladder
 * @returns {{weight:number, reps:number}[]}
 */
export function warmupSets(working, bar, plates, ladder = DEFAULT_LADDER) {
  if (!(working > bar)) return ladder.length && ladder[0].pct === null ? [{ weight: bar, reps: ladder[0].reps }] : [];
  const out = [];
  for (const step of ladder) {
    const raw = step.pct === null ? bar : (working * step.pct) / 100;
    const w = nearestLoadable(raw, bar, plates);
    if (w >= working) continue;
    if (out.length && out[out.length - 1].weight === w) continue; // no repeated weights
    out.push({ weight: w, reps: step.reps });
  }
  return out;
}
