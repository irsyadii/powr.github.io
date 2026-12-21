// @ts-check
/** Plate maths. Works in the user's unit (kg plates in kg, lb plates in lb). Plates come in pairs. */

const SCALE = 1000; // integer arithmetic in 1/1000 units avoids floating-point drift

export const DEFAULT_PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
export const DEFAULT_BAR = { kg: 20, lb: 45 };

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

/** Reachability table of per-side loads up to max (in g units). */
function table(plates, maxUnits) {
  const ok = new Uint8Array(maxUnits + 1);
  ok[0] = 1;
  for (let x = 1; x <= maxUnits; x++) for (const p of plates) if (p <= x && ok[x - p]) { ok[x] = 1; break; }
  return ok;
}

/** @param {number[]} plates */
function prep(plates) {
  const units = [...new Set(plates.filter((p) => p > 0).map((p) => Math.round(p * SCALE)))].sort((a, b) => b - a);
  const g = units.reduce((a, b) => gcd(a, b), 0) || 1;
  return { units: units.map((u) => u / g), g };
}

/** Pick plates for a reachable per-side load, largest plates first. */
function pick(units, ok, target) {
  const out = [];
  let rem = target;
  for (const p of units) {
    while (rem >= p && ok[rem - p]) { out.push(p); rem -= p; }
  }
  return out;
}

/**
 * Plates per side for a target total.
 * If the exact load is unreachable, returns the closest achievable total below it.
 * @param {number} target total (bar + plates)
 * @param {number} bar
 * @param {number[]} plates available plate sizes (unlimited pairs)
 * @returns {{perSide:number[], perSideLoad:number, total:number, diff:number, exact:boolean, belowBar:boolean}}
 */
export function plateBreakdown(target, bar, plates) {
  if (!(target >= bar)) return { perSide: [], perSideLoad: 0, total: bar, diff: target - bar, exact: target === bar, belowBar: target < bar };
  const { units, g } = prep(plates);
  const want = Math.floor(Math.round(((target - bar) / 2) * SCALE) / g);
  if (!units.length) return { perSide: [], perSideLoad: 0, total: bar, diff: target - bar, exact: target === bar, belowBar: false };
  const ok = table(units, want);
  let best = want;
  while (best > 0 && !ok[best]) best--;
  const perSide = pick(units, ok, best).map((u) => (u * g) / SCALE);
  const perSideLoad = (best * g) / SCALE;
  const total = bar + 2 * perSideLoad;
  const diff = Math.round((target - total) * SCALE) / SCALE;
  return { perSide, perSideLoad, total, diff, exact: diff === 0, belowBar: false };
}

/** Nearest loadable total to a target (ties go down). Never below the bar.
 * @param {number} target @param {number} bar @param {number[]} plates */
export function nearestLoadable(target, bar, plates) {
  if (target <= bar) return bar;
  const below = plateBreakdown(target, bar, plates).total;
  if (below === target) return below;
  const { units, g } = prep(plates);
  if (!units.length) return bar;
  const want = Math.round(((target - bar) / 2) * SCALE) / g;
  const limit = Math.ceil(want) + Math.max(...units);
  const ok = table(units, limit);
  let up = Math.ceil(want);
  while (up <= limit && !ok[up]) up++;
  const above = up <= limit ? bar + 2 * ((up * g) / SCALE) : below;
  return Math.abs(above - target) < Math.abs(target - below) ? above : below;
}
