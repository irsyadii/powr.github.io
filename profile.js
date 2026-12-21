// @ts-check
import { h, icon, iconBtn, mount, lockup, segmented, field } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { navigate } from '../router.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { barChart, hBars, lineChart } from '../ui/chart.js';
import { workoutDay, dayKeyAt, deviceOffsetMin, weekStartKey, addDays, parseDayKey } from '../domain/time.js';
import { weekStreak } from '../domain/streak.js';
import { workoutVolume, isCountable } from '../domain/volume.js';
import { fromKg, toKg, plain, parseNum } from '../domain/units.js';
import { workoutCard } from './history.js';
import { uuid } from '../util/uuid.js';
import * as fmt from '../util/format.js';

const view = { period: '30', month: /** @type {string|null} */ (null), kind: 'bodyweight' };
const CM_PER_IN = 2.54;

/** Is a backup overdue? ≥ 10 workouts or ≥ 14 days since the last backup. @param {any[]} workouts */
export function backupOverdue(workouts) {
  const st = getState();
  const last = st.lastBackupAt || 0;
  if (!workouts.length) return false;
  const since = workouts.filter((w) => (w.createdAt || w.startedAt) > last).length;
  const DAY14 = 14 * 86400000;
  if (!last) {
    const oldest = Math.min(...workouts.map((w) => w.createdAt || w.startedAt));
    return since >= 10 || Date.now() - oldest >= DAY14;
  }
  return since >= 10 || (since > 0 && Date.now() - last >= DAY14);
}

/** @param {HTMLElement} el */
export async function renderProfileTab(el) {
  if (!el.dataset.built) {
    el.dataset.built = '1';
    subscribe((s) => s.dataVersion, () => { if (!el.hidden) renderProfileTab(el); else el.dataset.stale = '1'; });
    subscribe((s) => s.measurements, () => { if (!el.hidden) renderProfileTab(el); });
    subscribe((s) => s.lastBackupAt, () => { if (!el.hidden) renderProfileTab(el); });
  }
  delete el.dataset.stale;
  const scroll = scrollY;
  const all = await repo.allWorkouts();
  const st = getState();
  const today = dayKeyAt(Date.now(), deviceOffsetMin(Date.now()));
  const streak = weekStreak(all.map(workoutDay), today, st.settings.weekStart);
  const overdue = backupOverdue(all);
  const stats = h('div.stack');
  const cal = h('section.card.stack-tight');
  const meas = h('section.card.stack-tight');
  mount(el,
    h('header.screen-header.profile-header', null, lockup(24), h('h1.sr-only', null, S.profileTitle), h('div.header-actions', null, iconBtn('gear', S.settings, { onclick: () => navigate('/settings') }))),
    h('div.screen-pad.stack', null,
      h('div.stat-row', null,
        h('div.stat', null, h('span.label', null, S.workouts), h('span.stat-value.mono', null, fmt.int(st.workoutCount))),
        h('div.stat', null, h('span.label', null, S.currentStreak), h('span.stat-value.mono', null, S.weeksShort(streak))),
        h('button.stat.stat-btn', { type: 'button', class: overdue ? 'is-warn' : '', onclick: () => navigate('/settings/data') },
          h('span.label', null, S.lastBackup), h('span.stat-value', null, overdue ? icon('alert', { size: 16 }) : null, st.lastBackupAt ? fmt.relDay(st.lastBackupAt) : S.never))),
      h('div.section-head', null, h('h2.section-title', null, S.stats)),
      segmented(Object.entries(S.period).map(([value, label]) => ({ value, label })), view.period, (v) => { view.period = v; drawStats(stats, all); }, S.stats),
      stats, cal, meas));
  drawStats(stats, all);
  drawCalendar(cal, all);
  drawMeasurements(meas);
  requestAnimationFrame(() => scrollTo(0, scroll));
}

/** @param {HTMLElement} el @param {any[]} all */
function drawStats(el, all) {
  const st = getState();
  const days = view.period === 'all' ? null : Number(view.period);
  const since = days ? Date.now() - days * 86400000 : 0;
  const ws = all.filter((w) => w.startedAt >= since);
  const span = days || Math.max(7, (Date.now() - (all[all.length - 1]?.startedAt || Date.now())) / 86400000);
  const perWeek = ws.length / Math.max(1, span / 7);
  const totalSec = ws.reduce((a, w) => a + w.durationSec, 0);
  // weekly volume: last N weeks (by configured week start)
  const nWeeks = days ? Math.max(1, Math.ceil(days / 7)) : Math.min(26, Math.max(1, Math.ceil(span / 7)));
  const thisWeek = weekStartKey(dayKeyAt(Date.now(), deviceOffsetMin(Date.now())), st.settings.weekStart);
  const weeks = Array.from({ length: nWeeks }, (_, i) => addDays(thisWeek, -7 * (nWeeks - 1 - i)));
  const vol = new Map(weeks.map((k) => [k, 0]));
  for (const w of all) {
    const k = weekStartKey(workoutDay(w), st.settings.weekStart);
    if (vol.has(k)) vol.set(k, /** @type {number} */ (vol.get(k)) + workoutVolume(w));
  }
  const u = fmt.unit();
  // sets per muscle group (primary muscle, completed non-warm-up sets)
  /** @type {Map<string, number>} */
  const muscles = new Map();
  for (const w of ws) for (const e of w.exercises) {
    const m = st.exercises.get(e.exerciseId)?.primaryMuscle || 'other';
    const n = e.sets.filter(isCountable).length;
    if (n) muscles.set(m, (muscles.get(m) || 0) + n);
  }
  const mRows = [...muscles.entries()].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ label: m.charAt(0).toUpperCase() + m.slice(1), value: n }));
  mount(el,
    h('div.stat-row', null,
      h('div.stat', null, h('span.label', null, S.perWeek), h('span.stat-value.mono', null, fmt.num(perWeek))),
      h('div.stat', null, h('span.label', null, S.totalTime), h('span.stat-value.mono', null, fmt.duration(totalSec)))),
    h('section.card.stack-tight', null, h('h2.card-title', null, S.weeklyVolume),
      barChart(weeks.map((k) => ({ label: fmt.shortDay(k), value: fromKg(/** @type {number} */ (vol.get(k)), u) })), { title: S.weeklyVolume, yFmt: (v) => fmt.compact(v) }), h('p.field-hint', null, u)),
    h('section.card.stack-tight', null, h('h2.card-title', null, S.setsPerMuscle), hBars(mRows, S.setsPerMuscle)));
}

/** @param {HTMLElement} el @param {any[]} all */
function drawCalendar(el, all) {
  const st = getState();
  const todayKey = dayKeyAt(Date.now(), deviceOffsetMin(Date.now()));
  const month = view.month || todayKey.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  /** @type {Map<string, any[]>} */
  const byDay = new Map();
  for (const w of all) { const k = workoutDay(w); if (k.startsWith(month)) byDay.set(k, [...(byDay.get(k) || []), w]); }
  const first = `${month}-01`;
  const start = weekStartKey(first, st.settings.weekStart);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [];
  for (let k = start; k <= `${month}-${String(daysInMonth).padStart(2, '0')}` || cells.length % 7; k = addDays(k, 1)) {
    const inMonth = k.startsWith(month);
    const has = byDay.has(k);
    cells.push(h('button.cal-day', {
      type: 'button', class: `${inMonth ? '' : 'is-out'}${has ? ' has-workout' : ''}${k === todayKey ? ' is-today' : ''}`,
      disabled: !inMonth, 'aria-label': `${fmt.dayLabel(k)}${has ? `, ${byDay.get(k)?.length} ${S.workouts.toLowerCase()}` : ''}`,
      onclick: () => openDay(k, byDay.get(k) || []),
    }, h('span', null, String(Number(k.slice(8)))), has ? h('span.cal-dot', { 'aria-hidden': 'true' }) : null));
    if (cells.length > 42) break;
  }
  const shift = (/** @type {number} */ d) => { const dt = new Date(Date.UTC(y, m - 1 + d, 1)); view.month = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`; drawCalendar(el, all); };
  mount(el,
    h('div.row-between', null,
      h('h2.card-title', null, S.calendar),
      h('div.cal-nav', null, iconBtn('chevronLeft', S.prevMonth, { onclick: () => shift(-1) }), h('span.cal-month', { 'aria-live': 'polite' }, fmt.monthTitle(y, m - 1)), iconBtn('chevronRight', S.nextMonth, { onclick: () => shift(1) }))),
    h('div.cal-grid', null, ...fmt.weekdayInitials(st.settings.weekStart).map((d) => h('span.cal-wd', { 'aria-hidden': 'true' }, d)), ...cells));
}

/** @param {string} key @param {any[]} ws */
function openDay(key, ws) {
  return openSheet({ title: fmt.dayLabel(key), body: (close) => {
    const wrap = h('div.stack', null, ...(ws.length ? ws.map(workoutCard) : [h('p.muted', null, S.noWorkoutsDay)]));
    wrap.addEventListener('click', (e) => {
      const c = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('.workout-card'));
      if (c) { close(); setTimeout(() => navigate(`/history/${c.dataset.id}`), 0); }
    });
    return wrap;
  } });
}

/** @param {HTMLElement} el */
function drawMeasurements(el) {
  const st = getState();
  const u = /** @type {'kg'|'lb'} */ (st.settings.unit);
  const isW = view.kind === 'bodyweight';
  const unitLabel = isW ? u : u === 'lb' ? 'in' : 'cm';
  const toDisp = (/** @type {number} */ v) => (isW ? fromKg(v, u) : u === 'lb' ? v / CM_PER_IN : v);
  const fromDisp = (/** @type {number} */ v) => (isW ? toKg(v, u) : u === 'lb' ? v * CM_PER_IN : v);
  const items = st.measurements.filter((/** @type {any} */ m) => m.kind === view.kind).sort((/** @type {any} */ a, /** @type {any} */ b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const edit = async (/** @type {any} */ m) => {
    const date = h('input.input', { type: 'date', value: m?.date || dayKeyAt(Date.now(), deviceOffsetMin(Date.now())), id: 'ms-date' });
    const val = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: m ? plain(toDisp(m.value)) : '', id: 'ms-val', autocomplete: 'off' });
    const err = h('p.error-text', { role: 'alert' });
    await openSheet({ title: isW ? S.bodyweight : S.waist, body: (close) => h('form.stack', { onsubmit: async (/** @type {Event} */ e) => {
      e.preventDefault();
      const n = parseNum(val.value);
      if (n == null || n <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { err.textContent = 'Enter a date and a value.'; return; }
      await repo.saveMeasurement({ id: m?.id || uuid(), date: date.value, kind: view.kind, value: fromDisp(n), createdAt: m?.createdAt || Date.now() });
      close(true);
    } }, h('div.grid-2', null, field(S.date, date), field(`${S.value} (${unitLabel})`, val)), err,
      h('div.sheet-actions', null, h('button.btn.btn-primary', { type: 'submit' }, S.save),
        m ? h('button.btn.btn-danger', { type: 'button', onclick: async () => { if (await confirmSheet({ title: S.deleteEntryQ, confirm: S.delete, danger: true })) { await repo.deleteMeasurement(m.id); close(true); } } }, S.delete) : null)) });
  };
  const pts = [...items].reverse().map((/** @type {any} */ m) => ({ x: parseDayKey(m.date), y: toDisp(m.value) }));
  mount(el,
    h('div.row-between', null, h('h2.card-title', null, S.measurements), h('button.btn.btn-secondary.btn-sm', { type: 'button', onclick: () => edit(null) }, icon('plus', { size: 20 }), S.addEntry)),
    segmented([{ value: 'bodyweight', label: S.bodyweight }, { value: 'waist', label: S.waist }], view.kind, (v) => { view.kind = v; drawMeasurements(el); }, S.measurements),
    lineChart(pts, { title: isW ? S.bodyweight : S.waist, yFmt: (v) => fmt.num(v), xFmt: (x) => fmt.shortDay(new Date(x).toISOString().slice(0, 10)) }),
    h('ul.list', { role: 'list' }, ...items.slice(0, 50).map((/** @type {any} */ m) => h('li', null, h('button.list-row', { type: 'button', onclick: () => edit(m) },
      h('span.row-main', null, h('span.row-title', null, fmt.dayLabel(m.date))), h('span.mono', null, `${fmt.num(toDisp(m.value))} ${unitLabel}`), icon('chevronRight', { size: 20, cls: 'row-chev' }))))));
}
