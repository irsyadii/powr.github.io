// @ts-check
import { h, icon, iconBtn, mount, header, field } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import * as repo from '../store/repo.js';
import { actionSheet, confirmSheet } from '../ui/sheet.js';
import { back, navigate } from '../router.js';
import { pickExercises } from './exercises.js';
import { startRoutine } from './workout.js';
import { toast } from '../ui/toast.js';
import { uuid } from '../util/uuid.js';
import { REST_OPTIONS } from '../domain/defaults.js';
import { toKg, fromKg, plain, parseNum, clock, toMeters, fromMeters, distUnit } from '../domain/units.js';
import { supersetWithNext, removeFromSuperset, moveExercise, normaliseSupersets } from '../domain/draft.js';
import { parseTimeInput } from '../ui/workout-editor.js';

/** @param {HTMLElement} el @param {string|null} id */
export function renderRoutineEditor(el, id) {
  const st = getState();
  const existing = id ? st.routines.find((/** @type {any} */ r) => r.id === id) : null;
  if (id && !existing) { mount(el, header(S.notFound, { back: () => back('/workout') })); return; }
  /** @type {any} */
  let r = existing ? structuredClone(existing) : { id: uuid(), folderId: null, name: '', notes: '', order: st.routines.length, exercises: [] };
  const u = /** @type {'kg'|'lb'} */ (st.settings.unit);
  const name = h('input.input', { type: 'text', value: r.name, maxlength: 200, id: 're-name', placeholder: 'Push day', autocomplete: 'off' });
  const folder = h('select.input.select', { id: 're-folder' }, h('option', { value: '' }, S.noFolder), ...st.folders.map((/** @type {any} */ f) => h('option', { value: f.id, selected: f.id === r.folderId }, f.name)));
  const notes = h('textarea.input', { rows: 2, id: 're-notes', maxlength: 10000 }, r.notes || '');
  const list = h('div.stack');
  const err = h('p.error-text', { role: 'alert' });

  const save = async () => {
    const n = name.value.trim();
    if (!n) { err.textContent = S.nameRequired; name.focus(); return null; }
    if (!r.exercises.length) { err.textContent = S.emptyWorkoutHint; return null; }
    r = { ...r, name: n, folderId: /** @type {HTMLSelectElement} */ (folder).value || null, notes: notes.value.trim(), exercises: normaliseSupersets(r.exercises) };
    try { const saved = await repo.saveRoutine(r); toast(S.saved, { kind: 'ok' }); return saved; } catch { err.textContent = S.saveFailed; return null; }
  };

  const draw = () => {
    const lib = getState().exercises;
    mount(list, ...r.exercises.map((/** @type {any} */ x, /** @type {number} */ i) => {
      const ex = lib.get(x.exerciseId);
      if (!ex) return null;
      const inSS = !!x.supersetGroup;
      const rest = h('select.input.select.select-sm', { 'aria-label': `${S.restTimer}: ${ex.name}` }, h('option', { value: '' }, S.useAppDefault), ...REST_OPTIONS.map((s) => h('option', { value: String(s), selected: x.restSec === s }, s ? clock(s) : S.off)));
      rest.addEventListener('change', () => { x.restSec = rest.value === '' ? null : Number(rest.value); });
      const exNotes = h('input.input', { type: 'text', value: x.notes || '', placeholder: S.addNote, 'aria-label': `${S.notes}: ${ex.name}`, maxlength: 2000 });
      exNotes.addEventListener('input', () => { x.notes = exNotes.value; });
      return h('section.card.stack-tight', { class: inSS ? 'in-superset' : '' },
        inSS ? h('div.ex-ss-label', null, S.superset) : null,
        h('div.ex-title-row', null, h('span.ex-name.truncate', null, ex.name), iconBtn('more', `${S.more}: ${ex.name}`, { onclick: () => exMenu(i) })),
        h('div.grid-2', null, rest, exNotes),
        h('div.routine-sets', null, ...x.sets.map((/** @type {any} */ s, /** @type {number} */ si) => targetRow(ex, x, s, si))),
        h('button.btn.btn-ghost.add-set', { type: 'button', onclick: () => { const last = x.sets[x.sets.length - 1]; x.sets.push(last ? { ...last } : { type: 'normal' }); draw(); } }, icon('plus', { size: 20 }), S.addSet));
    }), !r.exercises.length ? h('p.muted', null, S.emptyWorkoutHint) : null);
  };

  /** @param {any} ex @param {any} x @param {any} s @param {number} si */
  const targetRow = (ex, x, s, si) => {
    const typeBtn = h('button.set-badge', { type: 'button', 'aria-label': `${S.setType}: ${s.type}` }, s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(si + 1));
    typeBtn.addEventListener('click', async () => {
      const v = await actionSheet({ title: S.setType, items: [['normal', S.normalSet], ['warmup', S.warmupSet], ['drop', S.dropSet], ['failure', S.failureSet]].map(([value, label]) => ({ value, label, checked: s.type === value })) });
      if (v) { s.type = v; draw(); }
    });
    /** @param {string} ph @param {string} val @param {(v:string)=>void} on @param {string} mode */
    const inp = (ph, val, on, mode) => { const i = h('input.input.num-input', { type: 'text', inputmode: mode, placeholder: ph, value: val, 'aria-label': `${ex.name} set ${si + 1} ${ph}`, autocomplete: 'off' }); i.addEventListener('input', () => on(i.value)); return i; };
    const cells = [];
    if (['weight_reps', 'weighted_bodyweight', 'assisted_bodyweight'].includes(ex.type)) {
      cells.push(inp(u, s.targetWeightKg != null ? plain(fromKg(s.targetWeightKg, u)) : '', (v) => { const n = parseNum(v); if (n == null) delete s.targetWeightKg; else s.targetWeightKg = toKg(n, u); }, 'decimal'));
    }
    if (['weight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'bodyweight_reps'].includes(ex.type)) {
      cells.push(inp('reps', s.repsMin != null ? String(s.repsMin) : '', (v) => { const n = parseNum(v); if (n == null) delete s.repsMin; else s.repsMin = Math.floor(n); }, 'numeric'),
        h('span.range-dash', { 'aria-hidden': 'true' }, '–'),
        inp('max', s.repsMax != null && s.repsMax !== s.repsMin ? String(s.repsMax) : '', (v) => { const n = parseNum(v); if (n == null) s.repsMax = s.repsMin; else s.repsMax = Math.floor(n); }, 'numeric'));
    }
    if (ex.type === 'distance_duration') cells.push(inp(distUnit(u), s.distanceM != null ? plain(fromMeters(s.distanceM, u)) : '', (v) => { const n = parseNum(v); if (n == null) delete s.distanceM; else s.distanceM = toMeters(n, u); }, 'decimal'));
    if (['duration', 'distance_duration'].includes(ex.type)) cells.push(inp('time', s.durationSec != null ? clock(s.durationSec) : '', (v) => { const n = parseTimeInput(v); if (n == null) delete s.durationSec; else s.durationSec = n; }, 'numeric'));
    return h('div.target-row', null, typeBtn, ...cells, iconBtn('x', `${S.deleteSet} ${si + 1}`, { onclick: () => { x.sets.splice(si, 1); draw(); } }));
  };

  /** @param {number} i */
  const exMenu = async (i) => {
    const items = [];
    if (i < r.exercises.length - 1) items.push({ label: S.supersetWithNext, value: 'ss', icon: 'link' });
    if (r.exercises[i].supersetGroup) items.push({ label: S.removeSuperset, value: 'unss', icon: 'link' });
    items.push({ label: S.replace, value: 'replace', icon: 'swap' });
    if (i > 0) items.push({ label: S.moveUp, value: 'up', icon: 'arrowUp' });
    if (i < r.exercises.length - 1) items.push({ label: S.moveDown, value: 'down', icon: 'arrowDown' });
    items.push({ label: S.removeExercise, value: 'rm', icon: 'trash', danger: true });
    const a = await actionSheet({ title: getState().exercises.get(r.exercises[i].exerciseId)?.name || '', items });
    if (a === 'ss') r.exercises = supersetWithNext(uuid, r.exercises, i);
    if (a === 'unss') r.exercises = removeFromSuperset(r.exercises, i);
    if (a === 'up') r.exercises = moveExercise(r.exercises, i, -1);
    if (a === 'down') r.exercises = moveExercise(r.exercises, i, 1);
    if (a === 'rm') r.exercises = normaliseSupersets(r.exercises.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i));
    if (a === 'replace') { const p = await pickExercises({ single: true }); if (p?.[0]) r.exercises[i] = { ...r.exercises[i], exerciseId: p[0].id, sets: p[0].type === getState().exercises.get(r.exercises[i].exerciseId)?.type ? r.exercises[i].sets : [{ type: 'normal' }] }; }
    draw();
  };

  mount(el,
    header(existing ? S.edit : S.newRoutine, { back: () => back('/workout'), actions: [h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: async () => { if (await save()) back('/workout'); } }, S.save)] }),
    h('div.screen-pad.stack', null,
      field(S.workoutName, name),
      field(S.folder, folder), field(S.notes, notes),
      list,
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: async () => {
        const picked = await pickExercises({ single: false });
        if (!picked) return;
        for (const ex of picked) r.exercises.push({ exerciseId: ex.id, notes: '', restSec: null, supersetGroup: null, sets: [{ type: 'normal' }, { type: 'normal' }, { type: 'normal' }] });
        draw();
      } }, icon('plus', { size: 20 }), S.addExercise),
      err,
      existing ? h('div.stack', null,
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: async () => { const s = await save(); if (s) startRoutine(s); } }, icon('play', { size: 20 }), S.start),
        h('button.btn.btn-danger.btn-block', { type: 'button', onclick: async () => { if (await confirmSheet({ title: S.deleteRoutineQ, body: S.deleteRoutineBody, confirm: S.delete, danger: true })) { await repo.deleteRoutine(r.id); navigate('/workout', { replace: true }); } } }, S.delete)) : null));
  draw();
}
