// @ts-check
/** Synthesised sounds (Web Audio). No audio files. The AudioContext is created/resumed inside a user gesture
 * (the set-check tap), because browsers block audio started outside one.
 * [K] iOS may silence Web Audio when the ring/silent switch is on; device-test. */

const VOL = /** @type {Record<string, number>} */ ({ high: 0.9, normal: 0.5, low: 0.2, off: 0 });
/** @type {AudioContext|null} */
let ctx = null;

/** Call from a user gesture. */
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}

/** @param {number} freq @param {number} start @param {number} dur @param {number} gain @param {OscillatorType} type */
function tone(freq, start, dur, gain, type = 'sine') {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

/** @param {'bell'|'beep'|'pulse'|'check'|'pr'} kind @param {string} volume */
export function play(kind, volume) {
  const v = VOL[volume] ?? 0;
  if (!v) return;
  unlockAudio();
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.02;
  switch (kind) {
    case 'bell':
      for (let i = 0; i < 2; i++) { tone(880, t + i * 0.6, 0.55, v, 'sine'); tone(1320, t + i * 0.6, 0.4, v * 0.4, 'sine'); }
      break;
    case 'beep':
      for (let i = 0; i < 3; i++) tone(1000, t + i * 0.25, 0.14, v * 0.6, 'square');
      break;
    case 'pulse':
      tone(660, t, 0.18, v, 'triangle'); tone(990, t + 0.2, 0.18, v, 'triangle'); tone(660, t + 0.5, 0.18, v, 'triangle'); tone(990, t + 0.7, 0.25, v, 'triangle');
      break;
    case 'check':
      tone(1500, t, 0.06, v * 0.5, 'triangle');
      break;
    case 'pr':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.22, v * 0.7, 'triangle'));
      break;
  }
}
