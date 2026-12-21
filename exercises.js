// @ts-check
import { h, icon, iconBtn, mount, header, fold, field } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { openSheet, actionSheet } from '../ui/sheet.js';
import { navigate } from '../router.js';
import { MUSCLES, EQUIPMENT, TYPES } from '../domain/seed.js';
import { REST_OPTIONS } from '../domain/defaults.js';
import { clock } from '../domain/units.js';
import { uuid } from '../util/uuid.js';
import { toast } from '../ui/toast.js';
import * as fmt from '../util/format.js';

const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Filter + sort the library. @param {{q:string, muscle:string, equipment:string, sort:string, hidden:boolean}} f */
function filtered(f) {
  const st = getState();
  const q = fold(f.q.trim());
  const terms = q.split(/\s+/).filter(Boolean);
  const list = [...st.exercises.values()].filter((e) => {
    if (!f.hidden && e.archived) return false;
    if (f.muscle && e.primaryMuscle !== f.muscle && !e.secondary.includes(f.muscle)) return false;
    if (f.equipment && e.equipment !== f.equipment) return false;
    if (terms.length) { const n = fold(`${e.name} ${e.primaryMuscle} ${e.equipment}`); return terms.every((t) => n.includes(t)); }
    return true;
  });
  const last = (/** @type {any} */ e) => st.records.get(e.id)?.lastPerformedAt || 0;
  if (f.sort === 'recent') list.sort((a, b) => last(b) - last(a) || a.name.localeCompare(b.name));
  else list.sort((a, b) => a.name.localeCompare(b.name));
  // Exact-prefix matches first when searching
  if (terms.length && f.sort !== 'recent') list.sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)));
  return list;
}

/** Filter chips (muscle / equipment / sort). @param {any} f @param {() => void} onChange */
function filterBar(f, onChange) {
  const wrap = h('div.chip-row', { role: 'group', 'aria-label': 'Filters' });
  const render = () => mount(wrap,
    h('button.chip', { type: 'button', class: f.muscle ? 'is-on' : '', 'aria-pressed': String(!!f.muscle), onclick: async () => {
      const v = await actionSheet({ title: S.muscle, items: [{ label: S.allMuscles, value: '', checked: !f.muscle }, ...MUSCLES.map((m) => ({ label: cap(m), value: m, checked: f.muscle === m }))] });
      if (v !== undefined) { f.muscle = v; render(); onChange(); }
    } }, f.muscle ? cap(f.muscle) : S.muscle, icon('chevronDown', { size: 16 })),
    h('button.chip', { type: 'button', class: f.equipment ? 'is-on' : '', 'aria-pressed': String(!!f.equipment), onclick: async () => {
      const v = await actionSheet({ title: S.equipment, items: [{ label: S.allEquipment, value: '', checked: !f.equipment }, ...EQUIPMENT.map((m) => ({ label: cap(m), value: m, checked: f.equipment === m }))] });
      if (v !== undefined) { f.equipment = v; render(); onChange(); }
    } }, f.equipment ? cap(f.equipment) : S.equipment, icon('chevronDown', { size: 16 })),
    h('button.chip', { type: 'button', class: f.sort === 'recent' ? 'is-on' : '', 'aria-pressed': String(f.sort === 'recent'), onclick: () => { f.sort = f.sort === 'recent' ? 'az' : 'recent'; render(); onChange(); } }, f.sort === 'recent' ? S.sortRecent : S.sortAZ));
  render();
  return wrap;
}

/** @param {any} e */
function exMeta(e) {
  const last = getState().records.get(e.id)?.lastPerformedAt;
  return [cap(e.primaryMuscle), cap(e.equipment), last ? fmt.relDay(last) : null].filter(Boolean).join(' · ');
}

/* ---------- Exercises tab ---------- */

const tabFilter = { q: '', muscle: '', equipment: '', sort: 'az', hidden: false };
/** @type {HTMLElement|null} */
let listEl = null;
const PAGE = 80;
let shown = PAGE;

/** @param {HTMLElement} el */
export function renderExercisesTab(el) {
  if (el.dataset.built) { renderList(); return; }
  el.dataset.built = '1';
  const search = h('input.input.search-input', { type: 'search', placeholder: S.searchExercises, 'aria-label': S.searchExercises, value: tabFilter.q, autocomplete: 'off', enterkeyhint: 'search' });
  search.addEventListener('input', () => { tabFilter.q = search.value; shown = PAGE; renderList(); });
  listEl = h('ul.list', { role: 'list' });
  mount(el,
    header(S.exercisesTitle, { actions: [iconBtn('plus', S.createExercise, { onclick: async () => { const e = await editExerciseSheet(null); if (e) navigate(`/exercise/${e.id}`); } })] }),
    h('div.screen-pad.stack', null,
      h('div.search-wrap', null, icon('search', { size: 20, cls: 'search-icon' }), search),
      filterBar(tabFilter, () => { shown = PAGE; renderList(); }),
      listEl));
  listEl.addEventListener('click', (e) => {
    const row = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-id]'));
    if (row) navigate(`/exercise/${row.dataset.id}`);
    if (/** @type {HTMLElement} */ (e.target).closest('[data-more]')) { shown += PAGE; renderList(); }
  });
  subscribe((s) => s.exercises, () => renderList());
  subscribe((s) => s.records, () => renderList());
  renderList();
}

function renderList() {
  if (!listEl) return;
  const items = filtered(tabFilter);
  mount(listEl,
    ...(items.length ? items.slice(0, shown).map((e) => h('li', null, h('button.list-row', { type: 'button', dataset: { id: e.id } },
      h('span.row-main', null, h('span.row-title.truncate', null, e.name), h('span.row-sub.truncate', null, exMeta(e))),
      e.isCustom ? h('span.tag', null, S.custom) : null, e.archived ? h('span.tag', null, S.archived) : null,
      icon('chevronRight', { size: 20, cls: 'row-chev' })))) : [h('li.empty-inline', null, S.noResults)]),
    items.length > shown ? h('li', null, h('button.btn.btn-ghost.btn-block', { type: 'button', dataset: { more: '1' } }, S.loadMore)) : null);
}

/* ---------- picker ---------- */

/** Exercise picker sheet. @param {{single:boolean, title?:string}} o @returns {Promise<any[]|undefined>} */
export function pickExercises(o) {
  const f = { q: '', muscle: '', equipment: '', sort: 'recent', hidden: false };
  /** @type {string[]} */
  const picked = [];
  const search = h('input.input.search-input', { type: 'search', placeholder: S.searchExercises, 'aria-label': S.searchExercises, autocomplete: 'off', enterkeyhint: 'search' });
  const list = h('ul.list.picker-list', { role: 'list' });
  const addBtn = h('button.btn.btn-primary.btn-block', { type: 'button', disabled: true }, S.addN(0));
  let limit = 100;
  const render = () => {
    const items = filtered(f);
    mount(list,
      ...(items.length ? items.slice(0, limit).map((e) => {
        const on = picked.includes(e.id);
        return h('li', null, h('button.list-row.pick-row', { type: 'button', dataset: { id: e.id }, 'aria-pressed': o.single ? null : String(on), class: on ? 'is-picked' : '' },
          o.single ? null : h('span.pick-box', { 'aria-hidden': 'true' }, on ? h('span.pick-num.mono', null, String(picked.indexOf(e.id) + 1)) : null),
          h('span.row-main', null, h('span.row-title.truncate', null, e.name), h('span.row-sub.truncate', null, exMeta(e)))));
      }) : [h('li.empty-inline', null, S.noResults)]),
      items.length > limit ? h('li', null, h('button.btn.btn-ghost.btn-block', { type: 'button', dataset: { more: '1' } }, S.loadMore)) : null);
    addBtn.disabled = picked.length === 0;
    addBtn.textContent = S.addN(picked.length);
  };
  search.addEventListener('input', () => { f.q = search.value; limit = 100; render(); });
  return openSheet({
    title: o.title || S.selectExercises, full: true, className: 'picker-sheet',
    body: (close) => {
      list.addEventListener('click', (e) => {
        if (/** @type {HTMLElement} */ (e.target).closest('[data-more]')) { limit += 100; render(); return; }
        const row = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-id]'));
        if (!row) return;
        const id = /** @type {string} */ (row.dataset.id);
        if (o.single) { close([getState().exercises.get(id)]); return; }
        const i = picked.indexOf(id);
        if (i >= 0) picked.splice(i, 1); else picked.push(id);
        render();
      });
      addBtn.addEventListener('click', () => close(picked.map((id) => getState().exercises.get(id))));
      render();
      return h('div.picker', null,
        h('div.picker-top.stack-tight', null,
          h('div.search-wrap', null, icon('search', { size: 20, cls: 'search-icon' }), search),
          h('div.picker-tools', null, filterBar(f, render),
            h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { const e = await editExerciseSheet(null); if (e) { if (o.single) close([e]); else { picked.push(e.id); render(); } } } }, icon('plus', { size: 20 }), S.createExercise))),
        list,
        o.single ? null : h('div.picker-foot', null, addBtn));
    },
  });
}

/* ---------- create / edit ---------- */

/** @param {string[]} values @param {string} value @param {(v:string)=>string} label @param {string} id */
function select(values, value, label, id) {
  return h('select.input.select', { id }, ...values.map((v) => h('option', { value: v, selected: v === value }, label(v))));
}

/** Create (ex = null) or edit an exercise. @param {any|null} ex @returns {Promise<any>} */
export function editExerciseSheet(ex) {
  const isNew = !ex;
  const name = h('input.input', { type: 'text', id: 'ex-name', value: ex?.name || '', maxlength: 200, autocomplete: 'off' });
  const type = select(TYPES, ex?.type || 'weight_reps', (v) => S.types[v], 'ex-type');
  const primary = select(MUSCLES, ex?.primaryMuscle || 'chest', cap, 'ex-primary');
  const equipment = select(EQUIPMENT, ex?.equipment || 'barbell', cap, 'ex-eq');
  const restOpts = ['default', ...REST_OPTIONS.map(String)];
  const rest = select(restOpts, ex?.restSec == null ? 'default' : String(ex.restSec), (v) => (v === 'default' ? S.useAppDefault : v === '0' ? S.off : clock(Number(v))), 'ex-rest');
  const notes = h('textarea.input', { id: 'ex-notes', rows: 3, maxlength: 10000, placeholder: S.notesPlaceholder }, ex?.notes || '');
  const secondary = new Set(ex?.secondary || []);
  const secWrap = h('div.chip-wrap', { role: 'group', 'aria-label': S.secondaryMuscles });
  const renderSec = () => mount(secWrap, ...MUSCLES.map((m) => h('button.chip', { type: 'button', class: secondary.has(m) ? 'is-on' : '', 'aria-pressed': String(secondary.has(m)), onclick: () => { if (secondary.has(m)) secondary.delete(m); else secondary.add(m); renderSec(); } }, cap(m))));
  renderSec();
  const err = h('p.error-text', { role: 'alert' });
  return openSheet({
    title: isNew ? S.createExercise : S.editExercise, full: true,
    body: (close) => h('form.stack', {
      onsubmit: async (/** @type {Event} */ e) => {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) { err.textContent = S.nameRequired; name.focus(); return; }
        const dup = [...getState().exercises.values()].some((x) => x.nameLower === n.toLowerCase() && x.id !== ex?.id);
        if (dup) { err.textContent = S.duplicateName; name.focus(); return; }
        const rv = /** @type {HTMLSelectElement} */ (rest).value;
        const saved = await repo.saveExercise({
          ...(ex || { id: uuid(), isCustom: true, userModified: false, archived: false }),
          name: n, type: /** @type {HTMLSelectElement} */ (type).value, primaryMuscle: /** @type {HTMLSelectElement} */ (primary).value,
          secondary: [...secondary].filter((m) => m !== /** @type {HTMLSelectElement} */ (primary).value), equipment: /** @type {HTMLSelectElement} */ (equipment).value,
          notes: notes.value, restSec: rv === 'default' ? null : Number(rv),
        }).catch(() => null);
        if (!saved) { err.textContent = S.saveFailed; return; }
        close(saved);
      },
    },
    field(S.exerciseName, name),
    field(S.exerciseType, type, isNew ? undefined : 'Changing the type affects how new sets are logged. Past workouts keep their type.'),
    h('div.grid-2', null, field(S.primaryMuscle, primary), field(S.equipment, equipment)),
    h('div.field', null, h('span.field-label', null, S.secondaryMuscles), secWrap),
    field(S.defaultRestFor, rest),
    field(S.notes, notes),
    err,
    h('button.btn.btn-primary.btn-block', { type: 'submit' }, isNew ? S.create : S.save)),
  });
}

export { toast };
