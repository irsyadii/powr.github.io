// @ts-check
import { weekStartKey, addDays } from './time.js';

/** Streak: consecutive calendar weeks (configured week start) with ≥ 1 saved workout,
 * ending at the current week or, if the current week has none yet, the previous week.
 * @param {string[]} dayKeys workout days ('YYYY-MM-DD')
 * @param {string} todayKey
 * @param {number} weekStart 0=Sun,1=Mon,6=Sat
 * @returns {number} weeks */
export function weekStreak(dayKeys, todayKey, weekStart) {
  const weeks = new Set(dayKeys.map((k) => weekStartKey(k, weekStart)));
  let w = weekStartKey(todayKey, weekStart);
  if (!weeks.has(w)) w = addDays(w, -7);
  let n = 0;
  while (weeks.has(w)) { n++; w = addDays(w, -7); }
  return n;
}
