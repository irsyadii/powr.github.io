// @ts-check
/** Rest timer maths. The countdown is always derived from endAt; nothing accumulates. */

/** @param {number} endAt epoch ms @param {number} now epoch ms @returns {number} whole seconds left (ceil), ≥ 0 */
export function remainingSec(endAt, now) {
  return Math.max(0, Math.ceil((endAt - now) / 1000));
}

/** Seconds since the timer finished (0 while running). @param {number} endAt @param {number} now */
export function overdueSec(endAt, now) {
  return Math.max(0, Math.floor((now - endAt) / 1000));
}

/** Progress 0..1 of elapsed rest. @param {{endAt:number,durationSec:number}} t @param {number} now */
export function progress(t, now) {
  if (!t.durationSec) return 1;
  const left = Math.max(0, t.endAt - now) / 1000;
  return Math.min(1, Math.max(0, 1 - left / t.durationSec));
}

/** Adjust a running timer by delta seconds; never below now. @param {{endAt:number,durationSec:number}} t @param {number} delta @param {number} now */
export function adjust(t, delta, now) {
  const endAt = Math.max(now, t.endAt + delta * 1000);
  return { ...t, endAt, durationSec: Math.max(0, t.durationSec + delta) };
}

/** A late alarm is suppressed if the page was not visible when the timer expired.
 * @param {number} endAt @param {number} now @param {number} graceMs */
export function shouldAlarm(endAt, now, graceMs = 2000) {
  return now >= endAt && now - endAt <= graceMs;
}
