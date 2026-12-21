// @ts-check
import { DEFAULT_PLATES, DEFAULT_BAR } from './plates.js';
import { DEFAULT_LADDER } from './warmup.js';

export const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300];

export function defaultSettings() {
  return {
    unit: /** @type {'kg'|'lb'} */ ('kg'),
    weekStart: 1, // 0 Sun, 1 Mon, 6 Sat
    defaultRestSec: 90,
    rpe: false,
    bar: { ...DEFAULT_BAR },
    plates: { kg: [...DEFAULT_PLATES.kg], lb: [...DEFAULT_PLATES.lb] },
    warmupLadder: DEFAULT_LADDER.map((s) => ({ ...s })),
    step: { kg: 2.5, lb: 5, reps: 1 },
    sounds: { timerSound: 'bell', timerVolume: 'normal', checkVolume: 'low', prVolume: 'normal' },
    onboarded: false,
    backupSnoozeUntil: 0,
  };
}

/** Merge stored settings over defaults, keeping only known keys with the right types.
 * @param {any} stored */
export function mergeSettings(stored) {
  const d = defaultSettings();
  if (!stored || typeof stored !== 'object') return d;
  /** @type {any} */
  const out = d;
  if (stored.unit === 'kg' || stored.unit === 'lb') out.unit = stored.unit;
  if ([0, 1, 6].includes(stored.weekStart)) out.weekStart = stored.weekStart;
  if (Number.isFinite(stored.defaultRestSec) && stored.defaultRestSec >= 0 && stored.defaultRestSec <= 3600) out.defaultRestSec = stored.defaultRestSec;
  if (typeof stored.rpe === 'boolean') out.rpe = stored.rpe;
  for (const u of ['kg', 'lb']) {
    if (stored.bar && Number.isFinite(stored.bar[u]) && stored.bar[u] >= 0) out.bar[u] = stored.bar[u];
    if (stored.plates && Array.isArray(stored.plates[u])) {
      const p = stored.plates[u].filter((/** @type {any} */ x) => Number.isFinite(x) && x > 0 && x < 1000).slice(0, 20);
      if (p.length) out.plates[u] = [...new Set(p)].sort((a, b) => b - a);
    }
    if (stored.step && Number.isFinite(stored.step[u]) && stored.step[u] > 0) out.step[u] = stored.step[u];
  }
  if (stored.step && Number.isFinite(stored.step.reps) && stored.step.reps > 0) out.step.reps = stored.step.reps;
  if (Array.isArray(stored.warmupLadder)) {
    const l = stored.warmupLadder.filter((/** @type {any} */ s) => s && (s.pct === null || (Number.isFinite(s.pct) && s.pct > 0 && s.pct < 100)) && Number.isInteger(s.reps) && s.reps > 0).slice(0, 8);
    if (l.length) out.warmupLadder = l.map((/** @type {any} */ s) => ({ pct: s.pct, reps: s.reps }));
  }
  const S = stored.sounds || {};
  const vols = ['high', 'normal', 'low', 'off'];
  if (['bell', 'beep', 'pulse'].includes(S.timerSound)) out.sounds.timerSound = S.timerSound;
  for (const k of ['timerVolume', 'checkVolume', 'prVolume']) if (vols.includes(S[k])) out.sounds[k] = S[k];
  if (typeof stored.onboarded === 'boolean') out.onboarded = stored.onboarded;
  if (Number.isFinite(stored.backupSnoozeUntil)) out.backupSnoozeUntil = stored.backupSnoozeUntil;
  return out;
}
