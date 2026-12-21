// @ts-check
import { h, icon, iconBtn, mount, header, plateMark, lockup } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { confirmSheet, actionSheet, promptSheet } from '../ui/sheet.js';
import { navigate, back } from '../router.js';
import { toast } from '../ui/toast.js';
import { workoutVolume, doneSetCount, isCountable } from '../domain/volume.js';
import { epley } from '../domain/oneRm.js';
import { draftFromWorkout, routineExercisesFrom, cleanSet } from '../domain/draft.js';
import { weekStreak } from '../domain/streak.js';
import { workoutDay, dayKeyAt, deviceOffsetMin } from '../domain/time.js';
import { parseDuration, clock } from '../domain/units.js';
import { createEditor, prValue, prevText } from '../ui/workout-editor.js';
import { startWorkout } from './active.js';
import { openExerciseSheet } from './exercise-detail.js';
import { pickExercises } from './exercises.js';
import { uuid } from '../util/uuid.js';
import * as fmt from '../util/format.js';

/** PR count per workout, derived from the records cache. */
let prMemo = { records: /** @type {any} */ (null), map: new Map() };
export function prsByWorkout() {
  const recs = getState().records;
  if (prMemo.records === recs) return prMemo.map;
  /** @type {Map<string, {exerciseId:string, kind:string, value:number}[]>} */
  const map = new Map();
  for (const [exerciseId, r] of recs) for (const p of r.prs || []) {
    const l = map.get(p.workoutId) || [];
    l.push({ exerciseId, kind: p.kind, value: p.value });
    map.set(p.workoutId, l);
  }
  prMemo = { records: recs, map };
  return map;
}

/** Best set summary for a card. @param {any} ex */
function bestSet(ex) {
  const sets = ex.sets.filter(isCountable);
  if (!sets.length) return '';
  let best = sets[0];
  const score = (/** @type {any} */ s) => {
    if (ex.typeSnapshot === 'weight_reps' || ex.typeSnapshot === 'weighted_bodyweight') return epley(s.weightKg || 0, s.reps || 0) || (s.weightKg || 0);
    if (ex.typeSnapshot === 'duration') return s.durationSec || 0;
    if (ex.typeSnapshot === 'distance_duration') return s.distanceM || s.durationSec || 0;
    return s.reps || 0;
  };
  for (const s of sets) if (score(s) > score(best)) best = s;
  return prevText(ex.typeSnapshot, best);
}

/** @param {any} w */
export function workoutCard(w) {
  const prs = prsByWorkout().get(w.id)?.length || 0;
  return h('button.card.workout-card', { type: 'button', dataset: { id: w.id } },
    h('div.wc-head', null,
      h('span.wc-title.truncate', null, w.name),
      prs ? h('span.pr-badge', null, icon('trophy', { size: 16 }), S.prBadge(prs)) : null),
    h('div.wc-sub', null, `${fmt.workoutDate(w)} · ${fmt.workoutTime(w)}`),
    h('div.wc-stats', null,
      h('span', null, icon('timer', { size: 16 }), fmt.duration(w.durationSec)),
      h('span', null, icon('workout', { size: 16 }), fmt.volume(workoutVolume(w))),
      h('span', null, icon('check', { size: 16 }), S.setsCount(doneSetCount(w)))),
    h('ul.wc-exercises', null, ...w.exercises.slice(0, 3).map((/** @type {any} */ e) => h('li', null,
      h('span.truncate', null, `${e.sets.filter((/** @type {any} */ s) => s.done).length} × ${e.nameSnapshot}`), h('span.mono.wc-best', null, bestSet(e))))),
    w.exercises.length > 3 ? h('div.wc-more', null, `+${w.exercises.length - 3}`) : null);
}

/* ---------- tab ---------- */

const PAGE = 30;
/** @type {{list:HTMLElement, sentinel:HTMLElement, last:number|null, done:boolean, loading:boolean, lastMonth:string, version:number}|null} */
let tab = null;

/** @param {HTMLElement} el */
export function renderHistoryTab(el) {
  const v = getState().dataVersion;
  if (tab && el.dataset.built && tab.version === v) return;
  el.dataset.built = '1';
  const list = h('div.history-list');
  const sentinel = h('div.sentinel', { 'aria-hidden': 'true' });
  tab = { list, sentinel, last: null, done: false, loading: false, lastMonth: '', version: v };
  mount(el,
    h('header.screen-header', null, h('div.screen-title-wrap', null, h('h1.screen-title', null, S.historyTitle))),
    h('div.screen-pad', null, list, sentinel));
  list.addEventListener('click', (e) => {
    const c = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('.workout-card'));
    if (c) navigate(`/history/${c.dataset.id}`);
  });
  const io = new IntersectionObserver((entries) => { if (entries.some((x) => x.isIntersecting)) loadMore(); }, { rootMargin: '600px' });
  io.observe(sentinel);
  loadMore();
}

async function loadMore() {
  const t = tab;
  if (!t || t.loading || t.done) return;
  t.loading = true;
  const page = await repo.workoutPage(t.last, PAGE);
  if (t !== tab) return;
  t.loading = false;
  if (page.length < PAGE) t.done = true;
  if (!page.length && t.last == null) {
    mount(t.list, h('div.empty-state', null, plateMark(72), h('p', null, S.historyEmpty),
      h('button.btn.btn-primary', { type: 'button', onclick: () => startWorkout() }, S.startEmpty)));
    return;
  }
  const frag = document.createDocumentFragment();
  for (const w of page) {
    const m = fmt.monthHeader(w);
    if (m !== t.lastMonth) { frag.append(h('h2.month-head', null, m)); t.lastMonth = m; }
    frag.append(workoutCard(w));
  }
  t.list.append(frag);
  t.last = page.length ? page[page.length - 1].startedAt : t.last;
  // Fill the viewport if the sentinel is still visible.
  if (!t.done) requestAnimationFrame(() => { const r = t.sentinel.getBoundingClientRect(); if (r.top < innerHeight + 600) loadMore(); });
}

export function invalidateHistory() { if (tab) tab.version = -1; }

/* ---------- detail ---------- */

/** @param {HTMLElement} el @param {string} id @param {boolean} editing */
export async function renderWorkoutDetail(el, id, editing = false) {
  const w = await repo.getWorkout(id);
  if (!w) { mount(el, header(S.notFound, { back: () => back('/history') })); return; }
  if (editing) return renderEdit(el, w);
  const prs = prsByWorkout().get(w.id) || [];
  const prSetIds = new Set();
  for (const r of getState().records.values()) for (const p of r.prs || []) if (p.workoutId === w.id && p.setId) prSetIds.add(p.setId);
  mount(el,
    header(w.name, {
      back: () => back('/history'),
      sub: `${fmt.workoutDate(w)} · ${fmt.workoutTime(w)}`,
      actions: [iconBtn('more', S.more, { onclick: () => detailMenu(el, w) })],
    }),
    h('div.screen-pad.stack', null,
      h('div.stat-row', null,
        h('div.stat', null, h('span.label', null, S.duration), h('span.stat-value.mono', null, fmt.duration(w.durationSec))),
        h('div.stat', null, h('span.label', null, S.volume), h('span.stat-value.mono', null, fmt.volume(workoutVolume(w)))),
        h('div.stat', null, h('span.label', null, S.setsDone), h('span.stat-value.mono', null, String(doneSetCount(w))))),
      prs.length ? h('section.card.stack-tight', null, h('h2.card-title', null, S.prHighlights),
        h('ul.pr-list', null, ...prs.map((p) => h('li.pr-line', null, icon('trophy', { size: 16 }), h('span.pr-word', null, 'PR'),
          h('span', null, `${getState().exercises.get(p.exerciseId)?.name || ''} · ${S.prKinds[p.kind]} · ${prValue(p.kind, p.value)}`))))) : null,
      w.notes ? h('section.card', null, h('h2.card-title', null, S.notes), h('p.prewrap', null, w.notes)) : null,
      w.tags?.length ? h('div.chip-wrap', null, ...w.tags.map((/** @type {string} */ t) => h('span.tag', null, t))) : null,
      ...w.exercises.map((/** @type {any} */ e) => h('section.card.stack-tight', null,
        h('button.ex-name.left', { type: 'button', onclick: () => openExerciseSheet(e.exerciseId) }, e.nameSnapshot),
        e.notes ? h('p.row-sub.prewrap', null, e.notes) : null,
        h('ol.set-lines', null, ...e.sets.map((/** @type {any} */ s, /** @type {number} */ i) => h('li.set-line', { class: s.done ? '' : 'is-undone' },
          h('span.set-line-badge.mono', null, s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(i + 1)),
          h('span.mono', null, prevText(e.typeSnapshot, s)),
          s.rpe ? h('span.row-sub', null, `RPE ${s.rpe}`) : null,
          prSetIds.has(s.id) ? h('span.pr-mini', null, icon('trophy', { size: 16 }), 'PR') : null))))),
      h('div.stack', null,
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => startWorkout(draftFromWorkout(uuid, w)) }, icon('play', { size: 20 }), S.repeatWorkout),
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => renderWorkoutDetail(el, id, true) }, icon('edit', { size: 20 }), S.editWorkout))));
}

/** @param {HTMLElement} el @param {any} w */
async function detailMenu(el, w) {
  const a = await actionSheet({ title: w.name, items: [
    { label: S.editWorkout, value: 'edit', icon: 'edit' },
    { label: S.repeatWorkout, value: 'repeat', icon: 'play' },
    { label: S.saveAsRoutine, value: 'routine', icon: 'copy' },
    { label: S.deleteWorkout, value: 'delete', icon: 'trash', danger: true },
  ] });
  if (a === 'edit') renderWorkoutDetail(el, w.id, true);
  if (a === 'repeat') startWorkout(draftFromWorkout(uuid, w));
  if (a === 'routine') {
    const name = await promptSheet({ title: S.saveAsRoutine, label: S.workoutName, value: w.name });
    if (!name) return;
    const r = await repo.saveRoutine({ id: uuid(), folderId: null, name, notes: '', order: getState().routines.length, exercises: routineExercisesFrom(w) });
    toast(S.saved, { kind: 'ok' });
    navigate(`/routine/${r.id}`);
  }
  if (a === 'delete') {
    const ok = await confirmSheet({ title: S.deleteWorkoutQ, body: S.deleteWorkoutBody, confirm: S.delete, danger: true });
    if (!ok) return;
    await repo.deleteWorkout(w.id);
    toast(S.workoutDeleted, { kind: 'ok' });
    back('/history');
  }
}

/** @param {number} ms */
function toLocalInput(ms) {
  const d = new Date(ms);
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Edit a saved workout with the same row components as the active screen. @param {HTMLElement} el @param {any} w */
function renderEdit(el, w) {
  let cur = structuredClone(w);
  const name = h('input.input', { type: 'text', value: w.name, maxlength: 200, id: 'ed-name' });
  const start = h('input.input', { type: 'datetime-local', value: toLocalInput(w.startedAt), id: 'ed-start' });
  const dur = h('input.input', { type: 'text', value: clock(w.durationSec), id: 'ed-dur' });
  const notes = h('textarea.input', { rows: 3, id: 'ed-notes', maxlength: 10000 }, w.notes || '');
  const tags = h('input.input', { type: 'text', value: (w.tags || []).join(', '), id: 'ed-tags' });
  const err = h('p.error-text', { role: 'alert' });
  const body = h('div.editor-root');
  const save = async () => {
    const dSec = parseDuration(dur.value);
    if (!dSec) { err.textContent = S.invalidDuration; dur.focus(); return; }
    const startedAt = new Date(start.value).getTime();
    const exercises = cur.exercises.map((/** @type {any} */ e) => ({ ...e, sets: e.sets.map(cleanSet) })).filter((/** @type {any} */ e) => e.sets.length);
    if (!exercises.some((/** @type {any} */ e) => e.sets.some((/** @type {any} */ s) => s.done))) { err.textContent = S.needOneSet; return; }
    const sa = Number.isFinite(startedAt) ? startedAt : w.startedAt;
    const updated = {
      ...w, name: name.value.trim() || w.name, startedAt: sa, endedAt: sa + dSec * 1000, durationSec: dSec,
      tzOffsetMin: sa === w.startedAt ? w.tzOffsetMin : deviceOffsetMin(sa),
      notes: notes.value.trim(), tags: tags.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 30), exercises, updatedAt: Date.now(),
    };
    try { await repo.saveWorkout(updated); } catch { err.textContent = S.saveFailed; return; }
    toast(S.workoutUpdated, { kind: 'ok' });
    renderWorkoutDetail(el, w.id);
  };
  mount(el,
    header(S.editWorkout, { back: () => renderWorkoutDetail(el, w.id), actions: [h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: save }, S.save)] }),
    h('div.screen-pad.stack', null,
      h('div.field', null, h('label.field-label', { for: 'ed-name' }, S.workoutName), name),
      h('div.grid-2', null,
        h('div.field', null, h('label.field-label', { for: 'ed-start' }, S.startTime), start),
        h('div.field', null, h('label.field-label', { for: 'ed-dur' }, S.duration), dur)),
      h('div.field', null, h('label.field-label', { for: 'ed-notes' }, S.notes), notes),
      h('div.field', null, h('label.field-label', { for: 'ed-tags' }, S.tags), tags, h('p.field-hint', null, S.tagsHint)),
      body,
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: async () => {
        const picked = await pickExercises({ single: false });
        if (!picked?.length) return;
        cur = structuredClone(cur);
        for (const ex of picked) cur.exercises.push({ id: uuid(), exerciseId: ex.id, nameSnapshot: ex.name, typeSnapshot: ex.type, notes: '', restSec: null, supersetGroup: null, sets: [{ id: uuid(), type: 'normal', done: false }] });
        editor.update();
      } }, icon('plus', { size: 20 }), S.addExercise),
      err,
      h('div.sheet-actions', null,
        h('button.btn.btn-primary', { type: 'button', onclick: save }, S.saveChanges),
        h('button.btn.btn-secondary', { type: 'button', onclick: () => renderWorkoutDetail(el, w.id) }, S.discardChanges))));
  const editor = createEditor(body, {
    mode: 'edit',
    get: () => cur,
    set: (d, o) => { cur = d; if (o.render) editor.update(); },
    openExercise: (id) => openExerciseSheet(id),
    pickExercises: (o) => pickExercises(o),
  });
}

/* ---------- summary after save ---------- */

/** @param {HTMLElement} el @param {string} id */
export async function renderSummary(el, id) {
  const w = await repo.getWorkout(id);
  if (!w) { mount(el, header(S.notFound, { back: () => navigate('/history', { replace: true }) })); return; }
  const all = await repo.allWorkouts();
  const st = getState();
  const today = dayKeyAt(Date.now(), deviceOffsetMin(Date.now()));
  const streak = weekStreak(all.map(workoutDay), today, st.settings.weekStart);
  const number = all.filter((x) => x.startedAt <= w.startedAt).length;
  const prs = prsByWorkout().get(w.id) || [];
  mount(el,
    h('div.summary', null,
      h('div.summary-hero', null,
        lockup(28),
        h('p.label', null, S.summaryTitle),
        h('h1.summary-num', null, S.workoutNumber(number)),
        h('p.summary-name', null, w.name),
        h('div.stat-row', null,
          h('div.stat', null, h('span.label', null, S.currentStreak), h('span.stat-value.mono', null, S.weeksShort(streak))),
          h('div.stat', null, h('span.label', null, S.duration), h('span.stat-value.mono', null, fmt.duration(w.durationSec))),
          h('div.stat', null, h('span.label', null, S.volume), h('span.stat-value.mono', null, fmt.volume(workoutVolume(w)))))),
      h('section.stack-tight.summary-prs', null,
        h('h2.card-title', null, S.prHighlights),
        prs.length ? h('ul.pr-list', null, ...prs.map((p) => h('li.pr-card', null, icon('trophy', { size: 24 }),
          h('span.row-main', null, h('span.row-title', null, st.exercises.get(p.exerciseId)?.name || ''), h('span.row-sub', null, `PR · ${S.prKinds[p.kind]}`)),
          h('span.mono.pr-val', null, prValue(p.kind, p.value))))) : h('p.muted', null, S.noPrs)),
      h('div.stack', null,
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => navigate('/history', { replace: true }) }, S.done),
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => navigate(`/history/${w.id}`, { replace: true }).then(() => {
          const page = /** @type {HTMLElement} */ (document.getElementById('page'));
          renderWorkoutDetail(page, w.id, true);
        }) }, S.editWorkout))));
}

subscribe((s) => s.dataVersion, () => invalidateHistory());
