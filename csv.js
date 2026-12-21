// @ts-check
import { dayKeyAt } from './time.js';

export const CSV_COLUMNS = ['workout_id', 'date', 'workout_name', 'exercise', 'set_index', 'type', 'weightKg', 'reps', 'durationSec', 'distanceM', 'rpe'];

/** Quote a CSV cell; neutralise spreadsheet formula injection. @param {any} v */
export function cell(v) {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per set. @param {any[]} workouts */
export function workoutsToCsv(workouts) {
  const lines = [CSV_COLUMNS.join(',')];
  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);
  for (const w of sorted) {
    const date = dayKeyAt(w.startedAt, w.tzOffsetMin ?? 0);
    for (const ex of w.exercises) {
      ex.sets.forEach((s, i) => {
        lines.push([w.id, date, w.name, ex.nameSnapshot, i + 1, s.type, s.weightKg, s.reps, s.durationSec, s.distanceM, s.rpe].map(cell).join(','));
      });
    }
  }
  return lines.join('\r\n') + '\r\n';
}
