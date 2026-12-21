// @ts-check
import { fromKg, round2, clock, fromMeters, distUnit } from '../domain/units.js';
import { getState } from '../store/state.js';

const locale = typeof navigator !== 'undefined' ? navigator.language : 'en';
const nf2 = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const nfCompact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });

export const unit = () => /** @type {'kg'|'lb'} */ (getState().settings?.unit || 'kg');

/** @param {number} n */
export const num = (n) => nf2.format(round2(n));
/** @param {number} n */
export const int = (n) => nf0.format(n);
/** @param {number} n */
export const compact = (n) => nfCompact.format(n);

/** @param {number|null|undefined} kg */
export const weightNum = (kg) => (kg == null ? '' : num(fromKg(kg, unit())));
/** @param {number|null|undefined} kg */
export const weight = (kg) => (kg == null ? '–' : `${weightNum(kg)} ${unit()}`);
/** Volume: compact above 10k. @param {number} kg */
export const volume = (kg) => { const v = fromKg(kg, unit()); return `${v >= 10000 ? compact(v) : int(v)} ${unit()}`; };
/** @param {number|null|undefined} m */
export const distance = (m) => (m == null ? '–' : `${num(fromMeters(m, unit()))} ${distUnit(unit())}`);
export { clock };

/** "1 h 05 min" style duration. @param {number} sec */
export function duration(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Pace per km/mi. @param {number} distanceM @param {number} sec */
export function pace(distanceM, sec) {
  const d = fromMeters(distanceM, unit());
  if (!(d > 0) || !(sec > 0)) return '–';
  return `${clock(sec / d)} /${distUnit(unit())}`;
}

/** Format an instant at a stored offset (so travel does not shift it).
 * @param {number} ms @param {number} tzOffsetMin @param {Intl.DateTimeFormatOptions} opts */
export function at(ms, tzOffsetMin, opts) {
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(ms + tzOffsetMin * 60000));
}
/** @param {{startedAt:number,tzOffsetMin:number}} w */
export const workoutDate = (w) => at(w.startedAt, w.tzOffsetMin, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** @param {{startedAt:number,tzOffsetMin:number}} w */
export const workoutTime = (w) => at(w.startedAt, w.tzOffsetMin, { hour: 'numeric', minute: '2-digit' });
/** @param {{startedAt:number,tzOffsetMin:number}} w */
export const monthHeader = (w) => at(w.startedAt, w.tzOffsetMin, { month: 'long', year: 'numeric' });
/** @param {string} dayKey */
export const dayLabel = (dayKey) => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(dayKey + 'T00:00:00Z'));
/** @param {string} dayKey */
export const shortDay = (dayKey) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(dayKey + 'T00:00:00Z'));
/** Local date of an epoch on this device. @param {number} ms */
export const localDate = (ms) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms));
/** @param {number} ms */
export const localDateTime = (ms) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

/** Relative day: "today", "yesterday", "3 days ago", or a date. @param {number} ms */
export function relDay(ms) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const start = (/** @type {number} */ t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((start(Date.now()) - start(ms)) / 86400000);
  if (days >= 0 && days < 7) return rtf.format(-days, 'day');
  return localDate(ms);
}

/** Week-day names starting at weekStart. @param {number} weekStart */
export function weekdayInitials(weekStart) {
  const f = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2023, 0, 1 + ((weekStart + i) % 7)))));
}
/** @param {number} y @param {number} m0 */
export const monthTitle = (y, m0) => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m0, 1)));
