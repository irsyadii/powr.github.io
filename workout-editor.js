// @ts-check
/** The set-logging component shared by the active-workout screen and the saved-workout editor.
 * Renders once, then patches DOM nodes in place. A focused input is never overwritten. */
import { h, icon, iconBtn, mount, sr, haptic } from './dom.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import { toKg, fromKg, plain, parseNum, toMeters, fromMeters, distUnit, clock } from '../domain/units.js';
import { checkProblem, nextSet, supersetMembers, supersetWithNext, removeFromSuperset, moveExercise, normaliseSupersets } from '../domain/draft.js';
import { currentSessionPRs } from '../domain/records.js';
import { actionSheet, openSheet } from './sheet.js';
import { toast } from './toast.js';
import { uuid } from '../util/uuid.js';
import { REST_OPTIONS } from '../domain/defaults.js';
import * as fmt from '../util/format.js';

const WEIGHT_TYPES = new Set(['weight_reps', 'weighted_bodyweight', 'assisted_bodyweight']);

/** Column layout per exercise type. */
function columns(type) {
  const u = fmt.unit().toUpperCase();
  switch (type) {
    case 'weight_reps': return { cls: 't-wr', cols: [['weight', u], ['reps', S.colReps]] };
    case 'weighted_bodyweight': return { cls: 't-wr', cols: [['weight', `+${u}`], ['reps', S.colReps]] };
    case 'assisted_bodyweight': return { cls: 't-wr', cols: [['weight', `−${u}`], ['reps', S.colReps]] };
    case 'bodyweight_reps': return { cls: 't-r', cols: [['reps', S.colReps]] };
    case 'duration': return { cls: 't-r', cols: [['time', S.colTime]] };
    case 'distance_duration': return { cls: 't-wr', cols: [['distance', distUnit(fmt.unit()).toUpperCase()], ['time', S.colTime]] };
    default: return { cls: 't-wr', cols: [['weight', u], ['reps', S.colReps]] };
  }
}

/** Typed time: "130" → 90 s (last two digits are seconds), "1:30" → 90 s, "45" → 45 s. @param {string} str */
export function parseTimeInput(str) {
  const s = (str || '').trim();
  if (!s) return null;
  if (s.includes(':')) {
    if (!/^\d+(:\d{1,2}){1,2}$/.test(s)) return null;
    return s.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
  }
  if (!/^\d+$/.test(s)) return null;
  if (s.length <= 2) return Number(s);
  const sec = Number(s.slice(-2)), rest = s.slice(0, -2);
  const min = rest.length > 2 ? Number(rest.slice(-2)) + Number(rest.slice(0, -2)) * 60 : Number(rest);
  return min * 60 + sec;
}

/** Display value for a field. @param {string} field @param {any} set */
function fieldValue(field, set) {
  const u = fmt.unit();
  switch (field) {
    case 'weight': return set.weightKg != null ? plain(fromKg(set.weightKg, u)) : '';
    case 'reps': return set.reps != null ? String(set.reps) : '';
    case 'time': return set.durationSec != null ? clock(set.durationSec) : '';
    case 'distance': return set.distanceM != null ? plain(fromMeters(set.distanceM, u)) : '';
    default: return '';
  }
}

/** Compact "previous" text, no units. @param {string} type @param {any} p */
export function prevText(type, p) {
  if (!p) return '–';
  const u = fmt.unit();
  const w = p.weightKg != null ? plain(fromKg(p.weightKg, u)) : null;
  switch (type) {
    case 'weight_reps': return w != null && p.reps != null ? `${w}×${p.reps}` : p.reps != null ? `×${p.reps}` : '–';
    case 'weighted_bodyweight': return p.reps != null ? (w && p.weightKg > 0 ? `+${w}×${p.reps}` : `×${p.reps}`) : '–';
    case 'assisted_bodyweight': return p.reps != null ? (w && p.weightKg > 0 ? `−${w}×${p.reps}` : `×${p.reps}`) : '–';
    case 'bodyweight_reps': return p.reps != null ? `×${p.reps}` : '–';
    case 'duration': return p.durationSec != null ? clock(p.durationSec) : '–';
    case 'distance_duration': {
      const d = p.distanceM != null ? plain(fromMeters(p.distanceM, u)) : null;
      const t = p.durationSec != null ? clock(p.durationSec) : null;
      return [d, t].filter(Boolean).join(' · ') || '–';
    }
    default: return '–';
  }
}

/** Badge text: W/D/F or the working-set number. @param {any[]} sets @param {number} i */
function badgeText(sets, i) {
  const s = sets[i];
  if (s.type === 'warmup') return 'W';
  if (s.type === 'drop') return 'D';
  if (s.type === 'failure') return 'F';
  let n = 0;
  for (let k = 0; k <= i; k++) if (sets[k].type !== 'warmup') n++;
  return String(n);
}

/**
 * @param {HTMLElement} root
 * @param {{
 *   mode:'active'|'edit',
 *   get:()=>any,
 *   set:(next:any, o:{render:boolean})=>void,
 *   onCheck?:(d:any, exIndex:number, setIndex:number)=>void,
 *   onUncheck?:(d:any, exIndex:number, setIndex:number)=>void,
 *   openExercise?:(exerciseId:string)=>void,
 *   pickExercises?:(o:{single:boolean, title?:string})=>Promise<any[]|undefined>,
 *   tools?:{warmup:(ex:any, exIndex:number)=>void, plates:(ex:any)=>void},
 * }} opts
 */
export function createEditor(root, opts) {
  const list = h('div.ex-list');
  root.append(list);
  /** @type {Map<string, HTMLElement>} */
  const cards = new Map();
  /** @type {Set<string>} */
  const notesOpen = new Set();

  const st = () => getState();
  const previous = (/** @type {string} */ exId) => st().records?.get(exId)?.last?.sets || [];
  const record = (/** @type {string} */ exId) => st().records?.get(exId) || null;

  /** Mutate a clone of the draft and hand it back. @param {(d:any)=>void} fn @param {boolean} render */
  function mutate(fn, render = true) {
    const d = structuredClone(opts.get());
    fn(d);
    opts.set(d, { render });
  }

  /** Locate the exercise/set for an element. @param {Element} el */
  function locate(el) {
    const card = /** @type {HTMLElement|null} */ (el.closest('[data-ex]'));
    const row = /** @type {HTMLElement|null} */ (el.closest('[data-set]'));
    const d = opts.get();
    const exIndex = card ? d.exercises.findIndex((/** @type {any} */ e) => e.id === card.dataset.ex) : -1;
    const ex = exIndex >= 0 ? d.exercises[exIndex] : null;
    const setIndex = row && ex ? ex.sets.findIndex((/** @type {any} */ s) => s.id === row.dataset.set) : -1;
    return { d, exIndex, ex, setIndex, set: setIndex >= 0 ? ex.sets[setIndex] : null, card, row };
  }

  /* ---------- build ---------- */

  /** @param {any} ex */
  function buildCard(ex) {
    const card = h('section.ex-card', { dataset: { ex: ex.id } },
      h('div.ex-ss-label', { hidden: true }, S.superset),
      h('div.ex-title-row', null,
        h('button.ex-name', { type: 'button', dataset: { act: 'open-ex' } }, ''),
        iconBtn('more', S.more, { dataset: { act: 'menu' }, class: 'tap48' })),
      h('button.chip.rest-chip', { type: 'button', dataset: { act: 'rest' } }, icon('timer', { size: 16 }), h('span.rest-text')),
      h('div.ex-notes', { hidden: true }, h('textarea.input.notes-input', { rows: 2, placeholder: S.notesPlaceholder, 'aria-label': S.exNotes, maxlength: 2000, dataset: { field: 'exnotes' } })),
      h('div.set-head', { 'aria-hidden': 'true' }),
      h('div.set-rows', { role: 'list' }),
      h('div.ex-prs'),
      h('button.btn.btn-ghost.add-set', { type: 'button', dataset: { act: 'add-set' } }, icon('plus', { size: 20 }), S.addSet));
    return card;
  }

  /** @param {any} ex @param {any} set */
  function buildRow(ex, set) {
    const c = columns(ex.typeSnapshot);
    const row = h('div.set-row', { role: 'listitem', class: c.cls, dataset: { set: set.id } },
      h('button.set-badge', { type: 'button', dataset: { act: 'set-menu' } }, ''),
      h('button.set-prev', { type: 'button', dataset: { act: 'copy-prev' } }, ''),
      ...c.cols.map(([field]) => h('input.set-input', {
        type: 'text', dataset: { field, nav: '1', step: field },
        inputmode: field === 'reps' ? 'numeric' : field === 'time' ? 'numeric' : 'decimal',
        enterkeyhint: 'next', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', maxlength: 8,
      })),
      h('button.set-check', { type: 'button', dataset: { act: 'check' } }, h('span.check-box', null, icon('check', { size: 24 }))));
    return row;
  }

  /* ---------- patch ---------- */

  function update() {
    const d = opts.get();
    if (!d) return;
    const seen = new Set();
    let prevEl = /** @type {Element|null} */ (null);
    d.exercises.forEach((/** @type {any} */ ex, i) => {
      seen.add(ex.id);
      let card = cards.get(ex.id);
      if (!card) { card = buildCard(ex); cards.set(ex.id, card); }
      const want = prevEl ? prevEl.nextElementSibling : list.firstElementChild;
      if (want !== card) list.insertBefore(card, want);
      patchCard(card, d, i);
      prevEl = card;
    });
    for (const [id, el] of cards) if (!seen.has(id)) { el.remove(); cards.delete(id); }
  }

  /** @param {HTMLElement} card @param {any} d @param {number} i */
  function patchCard(card, d, i) {
    const ex = d.exercises[i];
    const name = /** @type {HTMLElement} */ (card.querySelector('.ex-name'));
    if (name.textContent !== ex.nameSnapshot) name.textContent = ex.nameSnapshot;
    const members = supersetMembers(d.exercises, i);
    const inSS = members.length > 1;
    card.classList.toggle('in-superset', inSS);
    card.classList.toggle('ss-first', inSS && members[0] === i);
    card.classList.toggle('ss-last', inSS && members[members.length - 1] === i);
    /** @type {HTMLElement} */ (card.querySelector('.ex-ss-label')).hidden = !(inSS && members[0] === i);
    const rest = /** @type {HTMLElement} */ (card.querySelector('.rest-text'));
    const rt = ex.restSec ? S.restLabel(clock(ex.restSec)) : S.restOff;
    if (rest.textContent !== rt) rest.textContent = rt;
    const notesWrap = /** @type {HTMLElement} */ (card.querySelector('.ex-notes'));
    const ta = /** @type {HTMLTextAreaElement} */ (notesWrap.querySelector('textarea'));
    notesWrap.hidden = !(ex.notes || notesOpen.has(ex.id));
    if (document.activeElement !== ta && ta.value !== (ex.notes || '')) ta.value = ex.notes || '';

    const c = columns(ex.typeSnapshot);
    const head = /** @type {HTMLElement} */ (card.querySelector('.set-head'));
    const headKey = `${c.cls}|${c.cols.map((x) => x[1]).join('|')}`;
    if (head.dataset.key !== headKey) {
      head.dataset.key = headKey;
      head.className = `set-head ${c.cls}`;
      mount(head, h('span', null, S.colSet), h('span', null, S.colPrevious), ...c.cols.map(([, l]) => h('span', null, l)), h('span.col-check', null, icon('check', { size: 16 })));
    }

    const rowsEl = /** @type {HTMLElement} */ (card.querySelector('.set-rows'));
    const prev = previous(ex.exerciseId);
    const prs = opts.mode === 'active' ? currentSessionPRs(ex.typeSnapshot, record(ex.exerciseId), ex.sets) : [];
    const prSets = new Set(prs.map((p) => p.setId).filter(Boolean));
    const rowSeen = new Set();
    let prevRow = /** @type {Element|null} */ (null);
    ex.sets.forEach((/** @type {any} */ s, si) => {
      rowSeen.add(s.id);
      let row = /** @type {HTMLElement|null} */ (rowsEl.querySelector(`:scope > [data-set="${s.id}"]`));
      if (row && !row.classList.contains(c.cls)) { row.remove(); row = null; }
      if (!row) row = buildRow(ex, s);
      const want = prevRow ? prevRow.nextElementSibling : rowsEl.firstElementChild;
      if (want !== row) rowsEl.insertBefore(row, want);
      patchRow(row, ex, si, prev[si], prSets.has(s.id));
      prevRow = row;
    });
    for (const r of [...rowsEl.children]) if (!rowSeen.has(/** @type {HTMLElement} */ (r).dataset.set)) r.remove();

    const prsEl = /** @type {HTMLElement} */ (card.querySelector('.ex-prs'));
    const prKey = prs.map((p) => `${p.kind}:${p.value}`).join('|');
    if (prsEl.dataset.key !== prKey) {
      prsEl.dataset.key = prKey;
      mount(prsEl, ...prs.map((p) => h('div.pr-line', null, icon('trophy', { size: 16 }), h('span.pr-word', null, 'PR'), h('span', null, `${S.prKinds[p.kind]} · ${prValue(p.kind, p.value)}`))));
    }
  }

  /** @param {HTMLElement} row @param {any} ex @param {number} si @param {any} prevSet @param {boolean} isPr */
  function patchRow(row, ex, si, prevSet, isPr) {
    const s = ex.sets[si];
    const badge = /** @type {HTMLElement} */ (row.querySelector('.set-badge'));
    const bt = badgeText(ex.sets, si);
    if (badge.textContent !== bt) badge.textContent = bt;
    badge.classList.toggle('is-typed', s.type !== 'normal');
    badge.setAttribute('aria-label', `${S.setOptions}: ${S.setLabel(ex.nameSnapshot, si + 1)}, ${typeName(s.type)}`);
    const pv = /** @type {HTMLElement} */ (row.querySelector('.set-prev'));
    const pt = prevText(ex.typeSnapshot, prevSet);
    if (pv.dataset.text !== pt + isPr) {
      pv.dataset.text = pt + isPr;
      mount(pv, h('span.prev-text', null, pt), isPr ? h('span.prev-pr', null, icon('trophy', { size: 16 }), sr(' PR')) : null);
    }
    pv.disabled = !prevSet;
    pv.setAttribute('aria-label', prevSet ? `${S.previousCopy}: ${pt}` : S.previousNone);
    for (const input of /** @type {NodeListOf<HTMLInputElement>} */ (row.querySelectorAll('input[data-field]'))) {
      const f = /** @type {string} */ (input.dataset.field);
      if (document.activeElement !== input) {
        const v = fieldValue(f, s);
        if (input.value !== v) input.value = v;
      }
      const ph = placeholderFor(f, ex.typeSnapshot, s, prevSet);
      if (input.placeholder !== ph) input.placeholder = ph;
      input.setAttribute('aria-label', `${S.setLabel(ex.nameSnapshot, si + 1)}: ${f === 'weight' ? fmt.unit() : f === 'distance' ? distUnit(fmt.unit()) : f === 'time' ? S.colTime : S.colReps}`);
    }
    row.classList.toggle('is-done', !!s.done);
    const chk = /** @type {HTMLElement} */ (row.querySelector('.set-check'));
    chk.setAttribute('aria-pressed', String(!!s.done));
    chk.setAttribute('aria-label', s.done ? S.uncompleteSet(si + 1) : S.completeSet(si + 1));
  }

  /** @param {string} field @param {string} type @param {any} s @param {any} prevSet */
  function placeholderFor(field, type, s, prevSet) {
    if (field === 'reps' && s.targetRepsMin != null) return `${s.targetRepsMin}–${s.targetRepsMax}`;
    if (prevSet) return fieldValue(field, prevSet) || '';
    return field === 'time' ? '0:00' : '';
  }

  /* ---------- events ---------- */

  root.addEventListener('click', async (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const btn = /** @type {HTMLElement|null} */ (t.closest('[data-act]'));
    if (!btn || !root.contains(btn)) return;
    const act = btn.dataset.act;
    const loc = locate(btn);
    if (!loc.ex) return;
    switch (act) {
      case 'check': return toggleCheck(loc);
      case 'copy-prev': {
        const p = previous(loc.ex.exerciseId)[loc.setIndex];
        if (!p) return;
        mutate((d) => {
          const s = d.exercises[loc.exIndex].sets[loc.setIndex];
          for (const k of ['weightKg', 'reps', 'durationSec', 'distanceM']) { if (p[k] != null) s[k] = p[k]; }
        });
        haptic(8);
        return;
      }
      case 'add-set':
        mutate((d) => { const ex = d.exercises[loc.exIndex]; ex.sets.push(nextSet(uuid, ex)); });
        requestAnimationFrame(() => {
          const rows = loc.card?.querySelectorAll('.set-row');
          const last = rows?.[rows.length - 1];
          /** @type {HTMLInputElement|null|undefined} */ (last?.querySelector('input'))?.focus();
        });
        return;
      case 'set-menu': return setMenu(loc);
      case 'rest': return restMenu(loc);
      case 'menu': return exerciseMenu(loc);
      case 'open-ex': return opts.openExercise?.(loc.ex.exerciseId);
    }
  });

  root.addEventListener('input', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    const f = input.dataset?.field;
    if (!f) return;
    const loc = locate(input);
    if (!loc.ex) return;
    if (f === 'exnotes') { mutate((d) => { d.exercises[loc.exIndex].notes = input.value; }, false); return; }
    if (!loc.set) return;
    mutate((d) => applyField(d.exercises[loc.exIndex].sets[loc.setIndex], f, input.value), false);
  });

  root.addEventListener('change', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (!input.dataset?.field) return;
    // Commit: re-render everything except the focused input.
    mutate(() => {}, true);
  });

  root.addEventListener('focusin', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (input.classList?.contains('set-input')) setTimeout(() => { try { input.setSelectionRange(0, input.value.length); } catch { /* */ } }, 0);
  });

  root.addEventListener('focusout', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (!input.classList?.contains('set-input')) return;
    // Normalise the display of the blurred field (e.g. "130" → "1:30").
    const loc = locate(input);
    if (loc.set) { const v = fieldValue(/** @type {string} */ (input.dataset.field), loc.set); if (input.value !== v) input.value = v; }
  });

  root.addEventListener('keydown', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (e.key === 'Enter' && input.classList?.contains('set-input')) { e.preventDefault(); focusNext(input); }
  });

  /* swipe-left to delete (shortcut only; the same action is in Set options) */
  /** @type {{row:HTMLElement, x:number, y:number, dx:number, active:boolean}|null} */
  let swipe = null;
  root.addEventListener('pointerdown', (e) => {
    const row = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('.set-row'));
    if (!row || e.pointerType === 'mouse' || /** @type {HTMLElement} */ (e.target).closest('input')) return;
    swipe = { row, x: e.clientX, y: e.clientY, dx: 0, active: false };
  });
  root.addEventListener('pointermove', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (!swipe.active && Math.abs(dy) > 12) { swipe = null; return; }
    if (!swipe.active && dx < -12 && Math.abs(dx) > Math.abs(dy)) swipe.active = true;
    if (swipe.active) { swipe.dx = Math.min(0, dx); swipe.row.style.setProperty('--dx', `${swipe.dx}px`); swipe.row.classList.add('is-swiping'); }
  });
  const endSwipe = () => {
    if (!swipe) return;
    const { row, dx, active } = swipe;
    swipe = null;
    row.classList.remove('is-swiping');
    row.style.setProperty('--dx', '0px');
    if (active && dx < -96) { const loc = locate(row); if (loc.set) deleteSet(loc); }
  };
  root.addEventListener('pointerup', endSwipe);
  root.addEventListener('pointercancel', endSwipe);

  /** @param {any} s @param {string} f @param {string} raw */
  function applyField(s, f, raw) {
    const u = fmt.unit();
    if (f === 'weight') { const n = parseNum(raw); if (n == null) delete s.weightKg; else s.weightKg = toKg(n, u); }
    else if (f === 'reps') { const n = parseNum(raw); if (n == null) delete s.reps; else s.reps = Math.floor(n); }
    else if (f === 'time') { const n = parseTimeInput(raw); if (n == null) delete s.durationSec; else s.durationSec = n; }
    else if (f === 'distance') { const n = parseNum(raw); if (n == null) delete s.distanceM; else s.distanceM = toMeters(n, u); }
    if (s.done && opts.mode === 'active' && f === 'reps' && !(s.reps > 0)) s.done = false;
  }

  /** @param {HTMLInputElement} input */
  function focusNext(input) {
    const all = /** @type {HTMLInputElement[]} */ ([...root.querySelectorAll('input[data-nav]')]);
    const i = all.indexOf(input);
    if (i >= 0 && i < all.length - 1) all[i + 1].focus(); else input.blur();
  }

  /** @param {ReturnType<typeof locate>} loc */
  function toggleCheck(loc) {
    if (!loc.set || !loc.ex) return;
    if (loc.set.done) {
      mutate((d) => { const s = d.exercises[loc.exIndex].sets[loc.setIndex]; s.done = false; delete s.completedAt; });
      opts.onUncheck?.(opts.get(), loc.exIndex, loc.setIndex);
      return;
    }
    // Empty fields take the visible placeholders (previous performance or the previous set), like a quick repeat.
    const d = structuredClone(opts.get());
    const ex = d.exercises[loc.exIndex];
    const s = ex.sets[loc.setIndex];
    const prevSet = previous(ex.exerciseId)[loc.setIndex];
    const src = prevSet || (loc.setIndex > 0 ? ex.sets[loc.setIndex - 1] : null);
    for (const k of ['weightKg', 'reps', 'durationSec', 'distanceM']) if (s[k] == null && src && src[k] != null) s[k] = src[k];
    if (s.reps == null && s.targetRepsMax != null) s.reps = s.targetRepsMax;
    const problem = checkProblem(ex.typeSnapshot, s);
    if (problem) {
      toast(problem === 'repsFailure' ? S.needRepsFailure : problem === 'time' ? S.needTime : problem === 'distance' ? S.needDistance : S.needReps, { kind: 'error' });
      const target = /** @type {HTMLInputElement|null} */ (loc.row?.querySelector(problem === 'time' ? '[data-field=time]' : problem === 'distance' ? '[data-field=distance]' : '[data-field=reps]'));
      target?.focus();
      return;
    }
    if (document.activeElement instanceof HTMLInputElement && loc.row?.contains(document.activeElement)) document.activeElement.blur();
    s.done = true;
    s.completedAt = Date.now();
    opts.set(d, { render: true });
    haptic(12);
    opts.onCheck?.(d, loc.exIndex, loc.setIndex);
  }

  /** @param {ReturnType<typeof locate>} loc */
  function deleteSet(loc) {
    const before = structuredClone(opts.get());
    mutate((d) => { d.exercises[loc.exIndex].sets.splice(loc.setIndex, 1); });
    opts.onUncheck?.(opts.get(), loc.exIndex, -1);
    toast(S.setDeleted, { action: { label: S.undo, run: () => opts.set(mergeUndo(before), { render: true }) }, ms: 6000 });
  }

  /** Undo restores the previous draft but keeps the current timer. @param {any} before */
  function mergeUndo(before) {
    const cur = opts.get();
    return { ...before, timer: cur.timer, name: cur.name };
  }

  /** @param {ReturnType<typeof locate>} loc */
  async function setMenu(loc) {
    if (!loc.set || !loc.ex) return;
    const showRpe = st().settings.rpe && !['duration', 'distance_duration'].includes(loc.ex.typeSnapshot);
    const r = await openSheet({
      title: S.setOptions,
      body: (close) => {
        const types = [['normal', S.normalSet], ['warmup', S.warmupSet], ['drop', S.dropSet], ['failure', S.failureSet]];
        return h('div.stack', null,
          h('h3.label', null, S.setType),
          h('ul.action-list', null, ...types.map(([v, l]) => h('li', null, h('button.action-item', { type: 'button', class: loc.set.type === v ? 'is-checked' : '', 'aria-current': loc.set.type === v ? 'true' : null, onclick: () => close({ type: v }) },
            h('span.action-text', null, h('span.action-label', null, l)), loc.set.type === v ? h('span.action-check', null, icon('check')) : null)))),
          showRpe ? h('div.stack-tight', null, h('h3.label', null, S.rpe),
            h('div.rpe-grid', null, ...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => h('button.chip', { type: 'button', class: loc.set.rpe === v ? 'is-on' : '', 'aria-pressed': String(loc.set.rpe === v), onclick: () => close({ rpe: loc.set.rpe === v ? null : v }) }, String(v))))) : null,
          h('button.btn.btn-danger.btn-block', { type: 'button', onclick: () => close({ del: true }) }, icon('trash', { size: 20 }), S.deleteSet));
      },
    });
    if (!r) return;
    const fresh = locate(/** @type {Element} */ (cards.get(loc.ex.id)?.querySelector(`[data-set="${loc.set.id}"]`) || loc.row));
    if (!fresh.set) return;
    if (/** @type {any} */ (r).del) return deleteSet(fresh);
    mutate((d) => {
      const s = d.exercises[fresh.exIndex].sets[fresh.setIndex];
      if (/** @type {any} */ (r).type) s.type = /** @type {any} */ (r).type;
      if ('rpe' in /** @type {any} */ (r)) { if (/** @type {any} */ (r).rpe == null) delete s.rpe; else s.rpe = /** @type {any} */ (r).rpe; }
    });
  }

  /** @param {ReturnType<typeof locate>} loc */
  async function restMenu(loc) {
    if (!loc.ex) return;
    const cur = loc.ex.restSec || 0;
    const v = await actionSheet({
      title: S.restTimer,
      items: REST_OPTIONS.map((s) => ({ label: s ? clock(s) : S.off, value: s, checked: s === cur })),
    });
    if (v === undefined) return;
    mutate((d) => { const ex = d.exercises.find((/** @type {any} */ x) => x.id === loc.ex.id); if (ex) ex.restSec = v || 0; });
  }

  /** @param {ReturnType<typeof locate>} loc */
  async function exerciseMenu(loc) {
    if (!loc.ex) return;
    const d = opts.get();
    const i = loc.exIndex;
    const inSS = supersetMembers(d.exercises, i).length > 1;
    const isWeight = WEIGHT_TYPES.has(loc.ex.typeSnapshot) && loc.ex.typeSnapshot !== 'assisted_bodyweight';
    /** @type {{label:string,value:string,icon?:string,danger?:boolean}[]} */
    const items = [
      { label: S.exNotes, value: 'notes', icon: 'note' },
      { label: S.restTimer, value: 'rest', icon: 'timer' },
    ];
    if (i < d.exercises.length - 1) items.push({ label: S.supersetWithNext, value: 'ss', icon: 'link' });
    if (inSS) items.push({ label: S.removeSuperset, value: 'unss', icon: 'link' });
    if (isWeight && opts.tools) items.push({ label: S.warmupCalc, value: 'warmup', icon: 'calc' }, { label: S.plateCalc, value: 'plates', icon: 'plate' });
    items.push({ label: S.replace, value: 'replace', icon: 'swap' });
    if (i > 0) items.push({ label: S.moveUp, value: 'up', icon: 'arrowUp' });
    if (i < d.exercises.length - 1) items.push({ label: S.moveDown, value: 'down', icon: 'arrowDown' });
    items.push({ label: S.removeExercise, value: 'remove', icon: 'trash', danger: true });
    const act = await actionSheet({ title: loc.ex.nameSnapshot, items });
    const idx = () => opts.get().exercises.findIndex((/** @type {any} */ x) => x.id === loc.ex.id);
    switch (act) {
      case 'notes':
        notesOpen.add(loc.ex.id); update();
        /** @type {HTMLElement|null} */ (cards.get(loc.ex.id)?.querySelector('textarea') || null)?.focus();
        break;
      case 'rest': restMenu(loc); break;
      case 'ss': mutate((dd) => { dd.exercises = supersetWithNext(uuid, dd.exercises, idx()); }); break;
      case 'unss': mutate((dd) => { dd.exercises = removeFromSuperset(dd.exercises, idx()); }); break;
      case 'warmup': opts.tools?.warmup(loc.ex, idx()); break;
      case 'plates': opts.tools?.plates(loc.ex); break;
      case 'up': mutate((dd) => { dd.exercises = moveExercise(dd.exercises, idx(), -1); }); break;
      case 'down': mutate((dd) => { dd.exercises = moveExercise(dd.exercises, idx(), 1); }); break;
      case 'replace': {
        const picked = await opts.pickExercises?.({ single: true, title: S.replaceTitle });
        const ne = picked?.[0];
        if (!ne) break;
        mutate((dd) => {
          const x = dd.exercises[idx()];
          const typeChanged = x.typeSnapshot !== ne.type;
          x.exerciseId = ne.id; x.nameSnapshot = ne.name; x.typeSnapshot = ne.type;
          if (typeChanged) x.sets = x.sets.map((/** @type {any} */ s) => ({ id: s.id, type: s.type, done: false }));
        });
        break;
      }
      case 'remove': {
        const before = structuredClone(opts.get());
        mutate((dd) => { dd.exercises.splice(idx(), 1); dd.exercises = normaliseSupersets(dd.exercises); });
        opts.onUncheck?.(opts.get(), -1, -1);
        toast(S.exerciseRemoved, { action: { label: S.undo, run: () => opts.set(mergeUndo(before), { render: true }) }, ms: 6000 });
        break;
      }
    }
  }

  update();
  return { update, focusNext };
}

/** @param {string} t */
function typeName(t) {
  return t === 'warmup' ? S.warmupSet : t === 'drop' ? S.dropSet : t === 'failure' ? S.failureSet : S.normalSet;
}

/** Human value for a PR kind. @param {string} kind @param {number} value */
export function prValue(kind, value) {
  switch (kind) {
    case 'heaviest': case 'e1rm': return fmt.weight(value);
    case 'setVolume': case 'sessionVolume': return fmt.volume(value);
    case 'mostReps': case 'sessionReps': return `${fmt.int(value)} ${S.colReps.toLowerCase()}`;
    case 'longestTime': return clock(value);
    case 'longestDistance': return fmt.distance(value);
    default: return String(value);
  }
}
