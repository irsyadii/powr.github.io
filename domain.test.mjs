import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toKg, fromKg, plain, parseNum, parseDuration, clock, weightInput } from '../js/domain/units.js';
import { epley } from '../js/domain/oneRm.js';
import { exerciseVolume, workoutVolume } from '../js/domain/volume.js';
import { deriveRecords, livePRs, currentSessionPRs, sessionsByExercise } from '../js/domain/records.js';
import { plateBreakdown, nearestLoadable, DEFAULT_PLATES } from '../js/domain/plates.js';
import { warmupSets } from '../js/domain/warmup.js';
import { weekStreak } from '../js/domain/streak.js';
import { dayKeyAt, weekStartKey } from '../js/domain/time.js';
import { remainingSec, overdueSec, adjust, shouldAlarm, progress } from '../js/domain/timer.js';
import { workoutsToCsv, cell } from '../js/domain/csv.js';
import { mergeSettings, defaultSettings } from '../js/domain/defaults.js';
import { SEED_EXERCISES, MUSCLES, EQUIPMENT, TYPES } from '../js/domain/seed.js';

test('unit round trip: 100 lb → kg → displays 100', () => {
  const kg = toKg(100, 'lb');
  assert.equal(kg, 45.359237);
  assert.equal(plain(fromKg(kg, 'lb')), '100');
  assert.equal(weightInput(kg, 'lb'), '100');
  for (const v of [2.5, 5, 45, 102.5, 135, 225, 315, 999.99]) assert.equal(plain(fromKg(toKg(v, 'lb'), 'lb')), String(v));
  assert.equal(plain(102.50), '102.5');
  assert.equal(plain(1.005), '1.01');
});

test('parsing numbers and durations', () => {
  assert.equal(parseNum('102,5'), 102.5);
  assert.equal(parseNum(' 80 '), 80);
  assert.equal(parseNum('-5'), null);
  assert.equal(parseNum('abc'), null);
  assert.equal(parseNum(''), null);
  assert.equal(parseDuration('1:30'), 90);
  assert.equal(parseDuration('90'), 90);
  assert.equal(parseDuration('1:02:03'), 3723);
  assert.equal(parseDuration('x'), null);
  assert.equal(clock(90), '1:30');
  assert.equal(clock(3723), '1:02:03');
});

test('Epley 1RM', () => {
  assert.equal(epley(100, 1), 100);
  assert.ok(Math.abs(epley(100, 5) - 116.66666666666667) < 1e-9);
  assert.equal(epley(100, 12), 140);
  assert.equal(epley(100, 13), null);
  assert.equal(epley(100, 0), null);
  assert.equal(epley(0, 5), null);
});

const S = (o) => ({ id: o.id || Math.random().toString(36).slice(2), type: 'normal', done: true, ...o });

test('volume excludes warm-ups, unchecked sets and non-weight types', () => {
  const sets = [S({ weightKg: 100, reps: 5 }), S({ type: 'warmup', weightKg: 60, reps: 10 }), S({ weightKg: 100, reps: 5, done: false }), S({ type: 'drop', weightKg: 80, reps: 8 }), S({ type: 'failure', weightKg: 90, reps: 3 })];
  assert.equal(exerciseVolume('weight_reps', sets), 500 + 640 + 270);
  assert.equal(exerciseVolume('weighted_bodyweight', sets), 1410);
  assert.equal(exerciseVolume('bodyweight_reps', sets), 0);
  assert.equal(exerciseVolume('assisted_bodyweight', sets), 0);
  assert.equal(workoutVolume({ exercises: [{ typeSnapshot: 'weight_reps', sets }, { typeSnapshot: 'duration', sets: [S({ durationSec: 60 })] }] }), 1410);
});

const W = (id, at, exs) => ({ id, startedAt: at, tzOffsetMin: 0, exercises: exs.map(([exerciseId, type, sets], i) => ({ id: `${id}-${i}`, exerciseId, typeSnapshot: type, nameSnapshot: exerciseId, sets })) });

test('PRs: baseline, strictly greater, ties, warm-ups excluded, set records', () => {
  const w1 = W('w1', 1000, [['bench', 'weight_reps', [S({ id: 'a', weightKg: 100, reps: 5 }), S({ id: 'b', weightKg: 100, reps: 5 })]]]);
  const w2 = W('w2', 2000, [['bench', 'weight_reps', [S({ id: 'c', weightKg: 100, reps: 5 }), S({ id: 'd', type: 'warmup', weightKg: 150, reps: 5 })]]]);
  const w3 = W('w3', 3000, [['bench', 'weight_reps', [S({ id: 'e', weightKg: 102.5, reps: 3 }), S({ id: 'f', type: 'drop', weightKg: 80, reps: 12 })]]]);
  const by = sessionsByExercise([w3, w1, w2]);
  const rec = deriveRecords('weight_reps', by.get('bench').sessions);
  // w1 is the baseline: no PRs. w2 ties and its heavier set is a warm-up: no PRs.
  assert.equal(rec.prs.filter((p) => p.workoutId !== 'w3').length, 0);
  const w3kinds = rec.prs.filter((p) => p.workoutId === 'w3').map((p) => p.kind).sort();
  // heaviest 102.5 > 100 → PR. e1rm: 102.5×(1+3/30)=112.75 < 116.67 → no. setVolume: 960 > 500 → PR (drop set counts).
  // sessionVolume: 307.5 + 960 = 1267.5 > 1000 → PR.
  assert.deepEqual(w3kinds, ['heaviest', 'sessionVolume', 'setVolume']);
  assert.equal(rec.best.heaviest.value, 102.5);
  assert.equal(rec.best.heaviest.setId, 'e');
  assert.equal(rec.best.sessionVolume.value, 1267.5);
  assert.equal(rec.setRecords[5].weightKg, 100);
  assert.equal(rec.setRecords[3].weightKg, 102.5);
  assert.equal(rec.setRecords[12].weightKg, 80);
  assert.equal(rec.sessionCount, 3);
  assert.equal(rec.last.workoutId, 'w3');
});

test('PRs: recompute after edit and delete', () => {
  const w1 = W('w1', 1000, [['sq', 'weight_reps', [S({ weightKg: 100, reps: 5 })]]]);
  const w2 = W('w2', 2000, [['sq', 'weight_reps', [S({ weightKg: 110, reps: 5 })]]]);
  let rec = deriveRecords('weight_reps', sessionsByExercise([w1, w2]).get('sq').sessions);
  assert.equal(rec.best.heaviest.value, 110);
  assert.equal(rec.prs.length, 4);
  // edit w2 down to a tie
  w2.exercises[0].sets[0].weightKg = 100;
  rec = deriveRecords('weight_reps', sessionsByExercise([w1, w2]).get('sq').sessions);
  assert.equal(rec.best.heaviest.value, 100);
  assert.equal(rec.best.heaviest.workoutId, 'w1');
  assert.equal(rec.prs.length, 0);
  // delete w1: w2 becomes baseline
  rec = deriveRecords('weight_reps', sessionsByExercise([w2]).get('sq').sessions);
  assert.equal(rec.prs.length, 0);
  assert.equal(rec.best.heaviest.workoutId, 'w2');
});

test('PRs: assisted has no weight-based PRs; duration and cardio kinds', () => {
  const a1 = W('a1', 1, [['pu', 'assisted_bodyweight', [S({ weightKg: 30, reps: 8 })]]]);
  const a2 = W('a2', 2, [['pu', 'assisted_bodyweight', [S({ weightKg: 10, reps: 10 })]]]);
  const rec = deriveRecords('assisted_bodyweight', sessionsByExercise([a1, a2]).get('pu').sessions);
  assert.deepEqual(rec.prs.map((p) => p.kind).sort(), ['mostReps', 'sessionReps']);
  assert.equal(rec.best.heaviest, undefined);
  const c1 = W('c1', 1, [['run', 'distance_duration', [S({ distanceM: 5000, durationSec: 1500 })]]]);
  const c2 = W('c2', 2, [['run', 'distance_duration', [S({ distanceM: 6000, durationSec: 1400 })]]]);
  const crec = deriveRecords('distance_duration', sessionsByExercise([c1, c2]).get('run').sessions);
  assert.deepEqual(crec.prs.map((p) => p.kind), ['longestDistance']);
  const d1 = W('d1', 1, [['plank', 'duration', [S({ durationSec: 60 })]]]);
  const d2 = W('d2', 2, [['plank', 'duration', [S({ durationSec: 61 })]]]);
  assert.deepEqual(deriveRecords('duration', sessionsByExercise([d1, d2]).get('plank').sessions).prs.map((p) => p.kind), ['longestTime']);
});

test('live PRs compare against history plus earlier sets in this workout', () => {
  const w1 = W('w1', 1000, [['bench', 'weight_reps', [S({ weightKg: 100, reps: 5 })]]]);
  const rec = deriveRecords('weight_reps', sessionsByExercise([w1]).get('bench').sessions);
  const s1 = S({ id: 's1', weightKg: 102.5, reps: 1 });
  assert.deepEqual(livePRs('weight_reps', rec, [], s1).map((p) => p.kind), ['heaviest']);
  // same weight again in the same workout: tie with earlier set, no PR
  const s2 = S({ id: 's2', weightKg: 102.5, reps: 1 });
  assert.deepEqual(livePRs('weight_reps', rec, [s1], s2).map((p) => p.kind), []);
  // session volume crossing fires once
  const s3 = S({ id: 's3', weightKg: 100, reps: 5 });
  assert.deepEqual(livePRs('weight_reps', rec, [s1, s2], s3).map((p) => p.kind), ['sessionVolume']);
  const s4 = S({ id: 's4', weightKg: 60, reps: 5 });
  assert.deepEqual(livePRs('weight_reps', rec, [s1, s2, s3], s4).map((p) => p.kind), []);
  // warm-up never counts; no history → no PRs
  assert.deepEqual(livePRs('weight_reps', rec, [], S({ type: 'warmup', weightKg: 200, reps: 1 })), []);
  assert.deepEqual(livePRs('weight_reps', null, [], S({ weightKg: 200, reps: 1 })), []);
  assert.deepEqual(currentSessionPRs('weight_reps', rec, [s1, s2, s3, s4]).map((p) => p.kind).sort(), ['heaviest', 'sessionVolume']);
});

test('plate calculator', () => {
  const kg = DEFAULT_PLATES.kg, lb = DEFAULT_PLATES.lb;
  let r = plateBreakdown(100, 20, kg);
  assert.deepEqual(r.perSide, [25, 15]);
  assert.equal(r.total, 100); assert.equal(r.exact, true);
  r = plateBreakdown(61, 20, kg);
  assert.equal(r.exact, false); assert.equal(r.total, 60); assert.equal(r.diff, 1); assert.deepEqual(r.perSide, [20]);
  r = plateBreakdown(225, 45, lb);
  assert.deepEqual(r.perSide, [45, 45]); assert.equal(r.total, 225);
  r = plateBreakdown(140, 20, kg);
  assert.deepEqual(r.perSide, [25, 25, 10]);
  r = plateBreakdown(102.5, 20, kg);
  assert.deepEqual(r.perSide, [25, 15, 1.25]);
  // unreachable with greedy but reachable exactly: plates 15 and 10 only, 20 per side
  r = plateBreakdown(60, 20, [15, 10]);
  assert.deepEqual(r.perSide, [10, 10]); assert.equal(r.exact, true);
  // below bar
  r = plateBreakdown(15, 20, kg);
  assert.equal(r.belowBar, true); assert.equal(r.total, 20);
  assert.equal(nearestLoadable(51.25, 20, kg), 50);
  assert.equal(nearestLoadable(71.75, 20, kg), 72.5);
});

test('warm-up ladder rounding', () => {
  assert.deepEqual(warmupSets(100, 20, DEFAULT_PLATES.kg), [
    { weight: 20, reps: 10 }, { weight: 50, reps: 5 }, { weight: 70, reps: 3 }, { weight: 85, reps: 1 }]);
  assert.deepEqual(warmupSets(102.5, 20, DEFAULT_PLATES.kg), [
    { weight: 20, reps: 10 }, { weight: 50, reps: 5 }, { weight: 72.5, reps: 3 }, { weight: 87.5, reps: 1 }]);
  assert.deepEqual(warmupSets(225, 45, DEFAULT_PLATES.lb), [
    { weight: 45, reps: 10 }, { weight: 110, reps: 5 }, { weight: 155, reps: 3 }, { weight: 190, reps: 1 }]);
  // light working weight
  // 50 % and 70 % round to the bar and are dropped as repeats; 85 % of 30 = 25.5 → 25
  assert.deepEqual(warmupSets(30, 20, DEFAULT_PLATES.kg), [{ weight: 20, reps: 10 }, { weight: 25, reps: 1 }]);
  assert.deepEqual(warmupSets(20, 20, DEFAULT_PLATES.kg), [{ weight: 20, reps: 10 }]);
});

test('streak across a year boundary, Monday vs Sunday week start', () => {
  const days = ['2025-12-22', '2025-12-31', '2026-01-05'];
  assert.equal(weekStreak(days, '2026-01-07', 1), 3);
  assert.equal(weekStreak(days, '2026-01-07', 0), 3);
  // Sunday + Monday pair
  assert.equal(weekStreak(['2026-01-04', '2026-01-05'], '2026-01-06', 1), 2);
  assert.equal(weekStreak(['2026-01-04', '2026-01-05'], '2026-01-06', 0), 1);
  // current week empty → counts from previous week
  assert.equal(weekStreak(['2025-12-29'], '2026-01-07', 1), 1);
  // gap of a full week breaks it
  assert.equal(weekStreak(['2025-12-15', '2025-12-29'], '2026-01-07', 1), 1);
  assert.equal(weekStreak([], '2026-01-07', 1), 0);
  assert.equal(weekStartKey('2026-01-01', 6), '2025-12-27');
});

test('timezone offset day assignment', () => {
  const t = Date.UTC(2026, 0, 1, 23, 30);
  assert.equal(dayKeyAt(t, 120), '2026-01-02');
  assert.equal(dayKeyAt(t, -300), '2026-01-01');
  assert.equal(dayKeyAt(t, 0), '2026-01-01');
  assert.equal(dayKeyAt(Date.UTC(2026, 0, 1, 2), -180), '2025-12-31');
});

test('rest timer remaining time after a background gap', () => {
  const start = 1_000_000;
  const t = { endAt: start + 90_000, durationSec: 90 };
  assert.equal(remainingSec(t.endAt, start), 90);
  assert.equal(remainingSec(t.endAt, start + 30_500), 60);
  // app backgrounded for 2 minutes
  assert.equal(remainingSec(t.endAt, start + 120_000), 0);
  assert.equal(overdueSec(t.endAt, start + 132_000), 42);
  assert.equal(shouldAlarm(t.endAt, start + 132_000), false);
  assert.equal(shouldAlarm(t.endAt, start + 90_500), true);
  const t2 = adjust(t, 15, start + 10_000);
  assert.equal(t2.endAt, start + 105_000); assert.equal(t2.durationSec, 105);
  const t3 = adjust(t, -120, start + 10_000);
  assert.equal(t3.endAt, start + 10_000);
  assert.equal(progress(t, start + 45_000), 0.5);
});

test('CSV export: one row per set, injection-safe', () => {
  const w = { ...W('w1', Date.UTC(2026, 0, 2, 10), [['x', 'weight_reps', [S({ weightKg: 100, reps: 5 })]]]), name: '=SUM(A1)' };
  w.exercises[0].nameSnapshot = 'Bench, "flat"';
  const csv = workoutsToCsv([w]);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[1], `w1,2026-01-02,'=SUM(A1),"Bench, ""flat""",1,normal,100,5,,,`);
  assert.equal(cell('-1'), "'-1");
});

test('settings merge keeps only known, well-typed keys', () => {
  const s = mergeSettings({ unit: 'lb', weekStart: 3, defaultRestSec: 'x', plates: { kg: [20, 'a', -1, 10] }, evil: 1, sounds: { timerVolume: 'loud', prVolume: 'off' } });
  assert.equal(s.unit, 'lb');
  assert.equal(s.weekStart, 1);
  assert.equal(s.defaultRestSec, 90);
  assert.deepEqual(s.plates.kg, [20, 10]);
  assert.equal(s.evil, undefined);
  assert.equal(s.sounds.timerVolume, 'normal');
  assert.equal(s.sounds.prVolume, 'off');
  assert.deepEqual(mergeSettings(null), defaultSettings());
});

test('seed library: ≥150 exercises, valid taxonomy, unique ids and names', () => {
  assert.ok(SEED_EXERCISES.length >= 150);
  assert.equal(new Set(SEED_EXERCISES.map((e) => e.seedId)).size, SEED_EXERCISES.length);
  assert.equal(new Set(SEED_EXERCISES.map((e) => e.name.toLowerCase())).size, SEED_EXERCISES.length);
  for (const e of SEED_EXERCISES) {
    assert.ok(TYPES.includes(e.type), e.name);
    assert.ok(MUSCLES.includes(e.primaryMuscle), e.name);
    for (const m of e.secondary) assert.ok(MUSCLES.includes(m), e.name);
    assert.ok(EQUIPMENT.includes(e.equipment), e.name);
  }
});

import { restAfterCheck, supersetWithNext, removeFromSuperset, moveExercise, completeAll, discardUnchecked, routineChanged, draftFromRoutine, nextSet, checkProblem } from '../js/domain/draft.js';

let n = 0;
const uid = () => `id${++n}`;
const X = (id, restSec, sets, g = null) => ({ id, exerciseId: id, nameSnapshot: id, typeSnapshot: 'weight_reps', notes: '', restSec, supersetGroup: g, sets });

test('rest timer rules: Off, next set is a drop set, supersets', () => {
  const a = X('a', 90, [S({ id: 'a1' }), S({ id: 'a2', type: 'drop', done: false })]);
  assert.equal(restAfterCheck([a], 0, 0), 0, 'next set is a drop set');
  assert.equal(restAfterCheck([a], 0, 1), 90);
  assert.equal(restAfterCheck([X('b', 0, [S({})])], 0, 0), 0, 'timer off');
  let exs = [X('p', 60, [S({})]), X('q', 120, [S({})]), X('r', 30, [S({})])];
  exs = supersetWithNext(uid, exs, 0);
  assert.equal(restAfterCheck(exs, 0, 0), 0, 'earlier superset member does not start a timer');
  assert.equal(restAfterCheck(exs, 1, 0), 120, 'last member starts it with its own rest');
  assert.equal(restAfterCheck(exs, 2, 0), 30);
  exs = removeFromSuperset(exs, 1);
  assert.equal(exs[0].supersetGroup, null, 'a group of one dissolves');
  // moving breaks contiguity → group dissolves
  let g = supersetWithNext(uid, [X('p', 60, []), X('q', 60, []), X('r', 60, [])], 0);
  g = moveExercise(g, 1, 1);
  assert.deepEqual(g.map((e) => e.supersetGroup), [null, null, null]);
});

test('finish helpers and set validation', () => {
  const d = { exercises: [X('a', 90, [S({ id: '1', weightKg: 100, reps: 5 }), S({ id: '2', done: false, weightKg: 100, reps: 5 }), S({ id: '3', done: false })])] };
  assert.deepEqual(completeAll(d, 1).exercises[0].sets.map((s) => s.id), ['1', '2']);
  assert.deepEqual(discardUnchecked(d).exercises[0].sets.map((s) => s.id), ['1']);
  assert.equal(checkProblem('weight_reps', { type: 'failure', reps: 0 }), 'repsFailure');
  assert.equal(checkProblem('weight_reps', { type: 'normal' }), 'reps');
  assert.equal(checkProblem('duration', { durationSec: 30 }), null);
  const ns = nextSet(uid, X('a', 90, [S({ weightKg: 80, reps: 8, type: 'drop' })]));
  assert.deepEqual([ns.weightKg, ns.reps, ns.type, ns.done], [80, 8, 'drop', false]);
});

test('routine → draft → changed detection', () => {
  const lib = new Map([['e1', { id: 'e1', name: 'Squat', type: 'weight_reps', restSec: null }]]);
  const r = { id: 'r', name: 'Legs', exercises: [{ exerciseId: 'e1', notes: '', restSec: null, supersetGroup: null, sets: [{ type: 'normal', targetWeightKg: 100, repsMin: 5, repsMax: 5 }, { type: 'normal', repsMin: 8, repsMax: 12 }] }] };
  const d = draftFromRoutine(uid, r, lib, 90);
  assert.equal(d.exercises[0].restSec, 90);
  assert.deepEqual([d.exercises[0].sets[0].weightKg, d.exercises[0].sets[0].reps], [100, 5]);
  assert.deepEqual([d.exercises[0].sets[1].targetRepsMin, d.exercises[0].sets[1].targetRepsMax], [8, 12]);
  assert.equal(routineChanged(d), false);
  d.exercises[0].sets.push(S({}));
  assert.equal(routineChanged(d), true);
});
