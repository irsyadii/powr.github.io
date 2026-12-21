// @ts-check
import { h, icon, iconBtn, mount, header, segmented } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import * as repo from '../store/repo.js';
import { openSheet, actionSheet } from '../ui/sheet.js';
import { back } from '../router.js';
import { prKindsFor } from '../domain/records.js';
import { epley } from '../domain/oneRm.js';
import { isCountable, setVolume } from '../domain/volume.js';
import { fromKg, clock, fromMeters } from '../domain/units.js';
import { lineChart } from '../ui/chart.js';
import { prValue, prevText } from '../ui/workout-editor.js';
import { editExerciseSheet } from './exercises.js';
import * as fmt from '../util/format.js';

const RANGES = { '1M': 31, '3M': 92, '6M': 183, '1Y': 366, All: 0 };
const tabMemory = { tab: 'charts', range: '3M' };

/** Sessions of one exercise, newest first. @param {string} exId */
async function sessionsOf(exId) {
  const all = await repo.allWorkouts();
  const out = [];
  for (const w of all) {
    const sets = w.exercises.filter((/** @type {any} */ e) => e.exerciseId === exId).flatMap((/** @type {any} */ e) => e.sets);
    if (sets.some((/** @type {any} */ s) => s.done)) out.push({ w, sets: sets.filter((/** @type {any} */ s) => s.done) });
  }
  return out;
}

/** Full page. @param {HTMLElement} el @param {string} id */
export async function renderExerciseDetail(el, id) {
  const ex = getState().exercises.get(id);
  if (!ex) { mount(el, header(S.notFound, { back: () => back('/exercises') })); return; }
  const body = h('div.screen-pad.stack');
  mount(el,
    header(ex.name, {
      back: () => back('/exercises'),
      sub: `${S.types[ex.type]} · ${ex.primaryMuscle.charAt(0).toUpperCase()}${ex.primaryMuscle.slice(1)}`,
      actions: [iconBtn('more', S.more, { onclick: async () => {
        const a = await actionSheet({ title: ex.name, items: [
          { label: S.editExercise, value: 'edit', icon: 'edit' },
          { label: ex.archived ? S.unarchive : S.archive, value: 'arch', icon: 'folder' },
        ] });
        if (a === 'edit') { const e = await editExerciseSheet(ex); if (e) renderExerciseDetail(el, id); }
        if (a === 'arch') { await repo.saveExercise({ ...ex, archived: !ex.archived }); renderExerciseDetail(el, id); }
      } })],
    }),
    body);
  await fillDetail(body, id, false);
}

/** Compact sheet (from the active workout). @param {string} id */
export function openExerciseSheet(id) {
  const ex = getState().exercises.get(id);
  if (!ex) return;
  const body = h('div.stack');
  fillDetail(body, id, true);
  return openSheet({ title: ex.name, full: true, body: () => body });
}

/** @param {HTMLElement} body @param {string} id @param {boolean} compact */
async function fillDetail(body, id, compact) {
  const ex = getState().exercises.get(id);
  mount(body, h('div.skeleton'));
  const sessions = await sessionsOf(id);
  const content = h('div.stack');
  const tabs = compact ? ['records', 'history'] : ['charts', 'history', 'records', 'notes'];
  if (!tabs.includes(tabMemory.tab)) tabMemory.tab = tabs[0];
  const labels = /** @type {Record<string,string>} */ ({ charts: S.chartsTab, history: S.historyTab, records: S.recordsTab, notes: S.notesTab });
  const show = (/** @type {string} */ t) => {
    tabMemory.tab = t;
    if (t === 'charts') mount(content, charts(ex, sessions));
    else if (t === 'history') mount(content, history(ex, sessions));
    else if (t === 'records') mount(content, records(ex, sessions));
    else mount(content, notesTab(ex));
  };
  mount(body, segmented(tabs.map((t) => ({ value: t, label: labels[t] })), tabMemory.tab, show, ex.name), content);
  show(tabMemory.tab);
}

/** @param {any} ex @param {any[]} sessions */
function charts(ex, sessions) {
  const wrap = h('div.stack');
  const area = h('div.stack');
  const render = () => {
    const days = /** @type {any} */ (RANGES)[tabMemory.range];
    const since = days ? Date.now() - days * 86400000 : 0;
    const ss = sessions.filter((x) => x.w.startedAt >= since).reverse();
    const series = (/** @type {(sets:any[])=>number|null} */ fn) => ss.map((x) => ({ x: x.w.startedAt, y: fn(x.sets.filter(isCountable)) })).filter((p) => p.y != null && p.y > 0);
    const max = (/** @type {number[]} */ a) => (a.length ? Math.max(...a) : null);
    const xFmt = (/** @type {number} */ t) => fmt.localDate(t);
    const u = fmt.unit();
    /** @type {[string, (sets:any[])=>number|null, (v:number)=>string, boolean][]} */
    let defs = [];
    if (['weight_reps', 'weighted_bodyweight'].includes(ex.type)) defs = [
      [S.heaviestWeight, (s) => max(s.filter((x) => x.reps > 0).map((x) => x.weightKg || 0)), (v) => fmt.num(fromKg(v, u)), false],
      [S.best1rm, (s) => max(s.map((x) => epley(x.weightKg || 0, x.reps || 0) || 0)), (v) => fmt.num(fromKg(v, u)), false],
      [S.sessionVolume, (s) => s.reduce((a, x) => a + setVolume(x), 0), (v) => fmt.compact(fromKg(v, u)), true],
      [S.totalReps, (s) => s.reduce((a, x) => a + (x.reps || 0), 0), (v) => fmt.int(v), true]];
    else if (['bodyweight_reps', 'assisted_bodyweight'].includes(ex.type)) defs = [
      [S.prKinds.mostReps, (s) => max(s.map((x) => x.reps || 0)), (v) => fmt.int(v), true],
      [S.totalReps, (s) => s.reduce((a, x) => a + (x.reps || 0), 0), (v) => fmt.int(v), true]];
    else if (ex.type === 'duration') defs = [[S.prKinds.longestTime, (s) => max(s.map((x) => x.durationSec || 0)), (v) => clock(v), true]];
    else defs = [
      [S.prKinds.longestDistance, (s) => max(s.map((x) => x.distanceM || 0)), (v) => fmt.num(fromMeters(v, u)), true],
      [S.prKinds.longestTime, (s) => max(s.map((x) => x.durationSec || 0)), (v) => clock(v), true]];
    mount(area, ...defs.map(([title, fn, yFmt, zero]) => h('section.card.stack-tight', null, h('h2.card-title', null, title), lineChart(series(fn), { title, yFmt, xFmt, zero }))));
  };
  wrap.append(segmented(Object.keys(RANGES).map((r) => ({ value: r, label: /** @type {any} */ (S.range)[r] })), tabMemory.range, (v) => { tabMemory.range = v; render(); }, 'Range'), area);
  render();
  return wrap;
}

/** @param {any} ex @param {any[]} sessions */
function history(ex, sessions) {
  if (!sessions.length) return h('p.muted.empty-inline', null, S.noHistory);
  return h('ul.list.history-sessions', { role: 'list' }, ...sessions.slice(0, 200).map(({ w, sets }) => h('li.card.stack-tight', null,
    h('div.row-between', null, h('span.row-title', null, w.name), h('span.row-sub', null, fmt.workoutDate(w))),
    h('ol.set-lines', null, ...sets.map((/** @type {any} */ s, /** @type {number} */ i) => h('li.set-line', null,
      h('span.set-line-badge.mono', null, s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(i + 1)),
      h('span.mono', null, prevText(ex.type, s)), s.rpe ? h('span.row-sub', null, `RPE ${s.rpe}`) : null))))));
}

/** @param {any} ex @param {any[]} sessions */
function records(ex, sessions) {
  const rec = getState().records.get(ex.id);
  const kinds = prKindsFor(ex.type);
  const wrap = h('div.stack');
  if (!rec) { wrap.append(h('p.muted.empty-inline', null, S.noHistory)); return wrap; }
  wrap.append(h('ul.list.record-list', { role: 'list' }, ...kinds.map((k) => {
    const b = rec.best[k];
    return h('li.record-row', null, icon('trophy', { size: 20 }), h('span.row-main', null, h('span.row-title', null, S.prKinds[k]), h('span.row-sub', null, b ? fmt.localDate(b.at) : '–')),
      h('span.record-val.mono', null, b ? prValue(k, b.value) : '–'));
  })));
  if (ex.type === 'distance_duration') {
    let best = null;
    for (const { sets } of sessions) for (const s of sets) if (isCountable(s) && s.distanceM > 0 && s.durationSec > 0) { const p = s.durationSec / s.distanceM; if (best == null || p < best.p) best = { p, s }; }
    wrap.append(h('div.card.row-between', null, h('span.row-title', null, S.bestPace), h('span.mono', null, best ? fmt.pace(best.s.distanceM, best.s.durationSec) : '–')));
  }
  const sr = Object.entries(rec.setRecords || {}).map(([r, v]) => [Number(r), /** @type {any} */ (v)]).sort((a, b) => a[0] - b[0]);
  if (sr.length) {
    wrap.append(h('section.card.stack-tight', null, h('h2.card-title', null, S.setRecords),
      h('table.table', null, h('thead', null, h('tr', null, h('th', { scope: 'col' }, S.repsCol), h('th', { scope: 'col' }, S.bestWeight), h('th', { scope: 'col' }, S.date))),
        h('tbody', null, ...sr.map(([r, v]) => h('tr', null, h('td.mono', null, String(r)), h('td.mono', null, fmt.weight(v.weightKg)), h('td', null, fmt.localDate(v.at))))))));
  }
  return wrap;
}

/** @param {any} ex */
function notesTab(ex) {
  const ta = h('textarea.input', { rows: 6, maxlength: 10000, placeholder: S.notesPlaceholder, 'aria-label': S.notes }, ex.notes || '');
  ta.addEventListener('change', () => repo.saveExercise({ ...getState().exercises.get(ex.id), notes: ta.value }));
  return h('div.stack', null, ta);
}
