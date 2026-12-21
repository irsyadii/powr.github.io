// @ts-check
/** Units: weight is stored in kilograms as an unrounded double; convert only for display and input. */

export const KG_PER_LB = 0.45359237;
export const M_PER_MI = 1609.344;

/** @typedef {'kg'|'lb'} WeightUnit */

/** @param {number} value @param {WeightUnit} unit */
export function toKg(value, unit) {
  return unit === 'lb' ? value * KG_PER_LB : value;
}

/** @param {number} kg @param {WeightUnit} unit */
export function fromKg(kg, unit) {
  return unit === 'lb' ? kg / KG_PER_LB : kg;
}

/** Round to 0.01. @param {number} n */
export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Plain (locale-independent) string for input fields: rounded to 0.01, trailing zeros trimmed.
 * @param {number|null|undefined} n */
export function plain(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return String(round2(n));
}

/** Weight for an input field in the user's unit. @param {number|null|undefined} kg @param {WeightUnit} unit */
export function weightInput(kg, unit) {
  return kg == null ? '' : plain(fromKg(kg, unit));
}

/** Parse a user-typed non-negative number. Accepts "," or "." as decimal separator.
 * @param {string} str @returns {number|null} */
export function parseNum(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim().replace(',', '.');
  if (s === '' || !/^\d*\.?\d*$/.test(s) || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Parse a duration typed as "90", "1:30" or "1:02:03" into seconds. @param {string} str */
export function parseDuration(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim();
  if (!s) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(s)) return null;
  const parts = s.split(':').map(Number);
  let sec = 0;
  for (const p of parts) sec = sec * 60 + p;
  return sec;
}

/** Seconds → "m:ss" or "h:mm:ss". @param {number} sec */
export function clock(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** Distance display unit follows the weight unit (kg → km, lb → mi). @param {WeightUnit} unit */
export function distUnit(unit) { return unit === 'lb' ? 'mi' : 'km'; }
/** @param {number} m @param {WeightUnit} unit */
export function fromMeters(m, unit) { return unit === 'lb' ? m / M_PER_MI : m / 1000; }
/** @param {number} v @param {WeightUnit} unit */
export function toMeters(v, unit) { return unit === 'lb' ? v * M_PER_MI : v * 1000; }
