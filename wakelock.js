// @ts-check
/** Screen Wake Lock while a workout is active. Re-acquired on visibilitychange (the browser releases it when hidden).
 * [V] iOS Safari 16.4+, installed web apps 18.4+. Unsupported or denied → caller shows a one-time notice. */

/** @type {any} */
let sentinel = null;
let wanted = false;

export const wakeLockSupported = () => 'wakeLock' in navigator;

/** @returns {Promise<boolean>} true if a lock is held */
async function acquire() {
  if (!wanted || !wakeLockSupported() || document.visibilityState !== 'visible') return false;
  if (sentinel && !sentinel.released) return true;
  try {
    sentinel = await /** @type {any} */ (navigator).wakeLock.request('screen');
    return true;
  } catch { sentinel = null; return false; }
}

/** @param {boolean} on @returns {Promise<boolean>} */
export async function setWakeLock(on) {
  wanted = on;
  if (on) return acquire();
  try { await sentinel?.release(); } catch { /* */ }
  sentinel = null;
  return false;
}

document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible') acquire(); });
