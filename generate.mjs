// Generates a synthetic POWR backup for performance and UI tests (not shipped, not seed data).
// node tests/fixtures/generate.mjs <workouts> > file.json
import { SEED_EXERCISES } from '../../js/domain/seed.js';

export function generate(n = 1000, seed = 42) {
  let x = seed;
  const rnd = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const id = (p, i) => `${p}${i.toString(36)}`;
  const now = Date.UTC(2026, 11, 20, 18);
  const lifts = SEED_EXERCISES.filter((e) => e.type === 'weight_reps').slice(0, 40);
  const exercises = SEED_EXERCISES.map((s) => ({ id: `seed-${s.seedId}`, name: s.name, nameLower: s.name.toLowerCase(), type: s.type, primaryMuscle: s.primaryMuscle, secondary: s.secondary, equipment: s.equipment, isCustom: false, seedId: s.seedId, userModified: false, archived: false, notes: '', restSec: null, createdAt: now, updatedAt: now }));
  const workouts = [];
  for (let i = 0; i < n; i++) {
    const startedAt = now - (n - i) * 1.4 * 86400000;
    const exs = [];
    for (let e = 0; e < 6; e++) {
      const lift = lifts[Math.floor(rnd() * lifts.length)];
      const base = 40 + Math.floor(rnd() * 60) + i * 0.02;
      exs.push({ id: id(`x${i}e`, e), exerciseId: `seed-${lift.seedId}`, nameSnapshot: lift.name, typeSnapshot: 'weight_reps', notes: '', restSec: 120, supersetGroup: null,
        sets: Array.from({ length: 4 }, (_, s) => ({ id: id(`s${i}e${e}s`, s), type: s === 0 ? 'warmup' : 'normal', weightKg: Math.round((s === 0 ? base * 0.5 : base) / 2.5) * 2.5, reps: 5 + Math.floor(rnd() * 6), done: true, completedAt: startedAt + s * 120000 })) });
    }
    workouts.push({ id: id('w', i), name: ['Push', 'Pull', 'Legs', 'Upper', 'Lower'][i % 5], routineId: null, startedAt, endedAt: startedAt + 3600000, tzOffsetMin: 60, durationSec: 3600, notes: '', tags: [], createdAt: startedAt, updatedAt: startedAt, exercises: exs });
  }
  return { app: 'powr', schemaVersion: 1, exportedAt: new Date(now).toISOString(), data: { exercises, folders: [], routines: [], workouts, measurements: [], settings: { unit: 'kg', onboarded: true } } };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  process.stdout.write(JSON.stringify(generate(Number(process.argv[2] || 1000))));
}
