import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateExport, mergeById, findHostileKeys, SCHEMA_VERSION } from '../js/domain/validate.js';

const now = 1766300000000;
function sample() {
  return {
    app: 'powr', schemaVersion: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(),
    data: {
      exercises: [{ id: 'seed-bb-bench', name: 'Bench Press (Barbell)', nameLower: 'bench press (barbell)', type: 'weight_reps', primaryMuscle: 'chest', secondary: ['triceps'], equipment: 'barbell', isCustom: false, seedId: 'bb-bench', userModified: false, archived: false, notes: '', restSec: null, createdAt: now, updatedAt: now }],
      folders: [{ id: 'f1', name: 'Push', order: 0 }],
      routines: [{ id: 'r1', folderId: 'f1', name: 'Push A', notes: '', order: 0, createdAt: now, updatedAt: now, exercises: [{ exerciseId: 'seed-bb-bench', notes: '', restSec: 120, supersetGroup: null, sets: [{ type: 'normal', targetWeightKg: 100, repsMin: 5, repsMax: 8 }] }] }],
      workouts: [{ id: 'w1', name: 'Push', routineId: 'r1', startedAt: now, endedAt: now + 3600000, tzOffsetMin: 60, durationSec: 3600, notes: 'ok', tags: ['heavy'], createdAt: now, updatedAt: now,
        exercises: [{ id: 'x1', exerciseId: 'seed-bb-bench', nameSnapshot: 'Bench Press (Barbell)', typeSnapshot: 'weight_reps', notes: '', restSec: null, supersetGroup: null,
          sets: [{ id: 's1', type: 'warmup', weightKg: 20, reps: 10, done: true, completedAt: now }, { id: 's2', type: 'normal', weightKg: 45.359237, reps: 5, rpe: 8, done: true, completedAt: now }] }] }],
      measurements: [{ id: 'm1', date: '2026-01-02', kind: 'bodyweight', value: 82.5, createdAt: now }],
      settings: { unit: 'lb' },
    },
  };
}

test('valid export round-trips through JSON with equal data', () => {
  const src = sample();
  const v = validateExport(JSON.parse(JSON.stringify(src)));
  assert.equal(v.ok, true);
  assert.deepEqual(v.data.workouts, src.data.workouts);
  assert.deepEqual(v.data.routines, src.data.routines);
  assert.deepEqual(v.data.exercises, src.data.exercises);
  assert.deepEqual(v.data.measurements, src.data.measurements);
  assert.deepEqual(v.data.folders, src.data.folders);
  assert.deepEqual(v.counts, { exercises: 1, folders: 1, routines: 1, workouts: 1, measurements: 1 });
});

test('rejects wrong types', () => {
  const s = sample(); s.data.workouts[0].startedAt = 'yesterday';
  const v = validateExport(s);
  assert.equal(v.ok, false); assert.match(v.error, /startedAt/);
  const s2 = sample(); s2.data.workouts[0].exercises[0].sets[0].reps = '10';
  assert.equal(validateExport(s2).ok, false);
  const s3 = sample(); s3.data.exercises[0].type = 'yoga';
  assert.equal(validateExport(s3).ok, false);
  const s4 = sample(); s4.data.workouts[0].exercises[0].sets[0].type = 'mega';
  assert.equal(validateExport(s4).ok, false);
});

test('rejects missing or invalid ids and duplicates', () => {
  const s = sample(); delete s.data.workouts[0].id;
  assert.equal(validateExport(s).ok, false);
  const s2 = sample(); s2.data.workouts[0].exercises[0].sets[0].id = '../../etc';
  assert.equal(validateExport(s2).ok, false);
  const s3 = sample(); s3.data.workouts.push(structuredClone(s3.data.workouts[0]));
  assert.match(validateExport(s3).error, /duplicate/);
  const s4 = sample(); s4.data.workouts[0].exercises[0].exerciseId = 'ghost';
  assert.match(validateExport(s4).error, /missing exercise/);
});

test('rejects huge arrays', () => {
  const s = sample();
  s.data.workouts[0].exercises[0].sets = Array.from({ length: 101 }, (_, i) => ({ id: `s${i}`, type: 'normal', done: true }));
  assert.match(validateExport(s).error, /too many/);
  const s2 = sample(); s2.data.workouts[0].notes = 'x'.repeat(10001);
  assert.match(validateExport(s2).error, /too long/);
});

test('rejects prototype-pollution keys', () => {
  const raw = JSON.parse('{"app":"powr","schemaVersion":1,"data":{"workouts":[],"__proto__":{"polluted":1}}}');
  const v = validateExport(raw);
  assert.equal(v.ok, false); assert.match(v.error, /unsafe key/);
  assert.equal(({}).polluted, undefined);
  const raw2 = JSON.parse('{"app":"powr","schemaVersion":1,"data":{"exercises":[{"constructor":{"prototype":{"x":1}}}]}}');
  assert.equal(validateExport(raw2).ok, false);
  assert.deepEqual(findHostileKeys({ a: [{ b: { prototype: 1 } }] }), ['$.a.0.b.prototype']);
});

test('rejects non-POWR and newer-version files; strips unknown keys', () => {
  assert.equal(validateExport(null).ok, false);
  assert.equal(validateExport([]).ok, false);
  assert.equal(validateExport({ app: 'other', schemaVersion: 1, data: {} }).ok, false);
  assert.match(validateExport({ app: 'powr', schemaVersion: 99, data: {} }).error, /newer/);
  const s = sample(); s.data.workouts[0].injected = '<script>';
  const v = validateExport(s);
  assert.equal(v.ok, true); assert.equal(v.data.workouts[0].injected, undefined);
});

test('merge by id: newer updatedAt wins', () => {
  const a = [{ id: '1', updatedAt: 5, v: 'old' }, { id: '2', updatedAt: 9, v: 'keep' }];
  const b = [{ id: '1', updatedAt: 6, v: 'new' }, { id: '2', updatedAt: 9, v: 'tie' }, { id: '3', updatedAt: 1, v: 'add' }];
  assert.deepEqual(mergeById(a, b).map((x) => x.v), ['new', 'keep', 'add']);
});
