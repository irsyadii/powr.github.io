// @ts-check
/** Calendar-day helpers. Day keys are 'YYYY-MM-DD' strings.
 * A workout's day is derived from local time at the offset stored with it, so travel never moves it. */

/** Minutes east of UTC at the given instant, on this device. @param {number} ms */
export function deviceOffsetMin(ms) {
  return -new Date(ms).getTimezoneOffset();
}

/** @param {number} ms epoch @param {number} tzOffsetMin minutes east of UTC */
export function dayKeyAt(ms, tzOffsetMin) {
  const d = new Date(ms + tzOffsetMin * 60000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** @param {string} key */
export function parseDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** @param {number} utcMs */
export function keyFromUtc(utcMs) {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** @param {string} key @param {number} days */
export function addDays(key, days) {
  return keyFromUtc(parseDayKey(key) + days * 86400000);
}

/** 0 = Sunday … 6 = Saturday. @param {string} key */
export function weekday(key) {
  return new Date(parseDayKey(key)).getUTCDay();
}

/** First day of the week containing key. @param {string} key @param {number} weekStart 0=Sun,1=Mon,6=Sat */
export function weekStartKey(key, weekStart) {
  const back = (weekday(key) - weekStart + 7) % 7;
  return addDays(key, -back);
}

/** Workout's local day. @param {{startedAt:number,tzOffsetMin:number}} w */
export function workoutDay(w) {
  return dayKeyAt(w.startedAt, w.tzOffsetMin);
}
