// @ts-check
import { h, mount, field } from './dom.js';
import { openSheet } from './sheet.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import { plateBreakdown } from '../domain/plates.js';
import { warmupSets } from '../domain/warmup.js';
import { parseNum, plain, fromKg, toKg } from '../domain/units.js';

/** Plate calculator sheet. @param {number|null} startKg */
export function plateSheet(startKg) {
  const st = getState().settings;
  const u = /** @type {'kg'|'lb'} */ (st.unit);
  const target = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: startKg ? plain(fromKg(startKg, u)) : '', enterkeyhint: 'done', autocomplete: 'off' });
  const bar = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: plain(st.bar[u]), enterkeyhint: 'done', autocomplete: 'off' });
  const out = h('div.calc-out', { 'aria-live': 'polite' });
  const render = () => {
    const t = parseNum(target.value), b = parseNum(bar.value) ?? 0;
    if (t == null) { mount(out, h('p.muted', null, `Enter a target in ${u}.`)); return; }
    const r = plateBreakdown(t, b, st.plates[u]);
    if (r.belowBar) { mount(out, h('p.warn-text', null, `Target is below the bar (${plain(b)} ${u}).`)); return; }
    mount(out,
      h('div.plate-viz', { 'aria-hidden': 'true' }, ...r.perSide.map((p) => h('span.plate-chip', null, plain(p)))),
      h('p.calc-line', null, h('span.label', null, 'Per side'), h('span.mono', null, r.perSide.length ? r.perSide.map(plain).join(' + ') : 'empty bar')),
      h('p.calc-line', null, h('span.label', null, 'Total'), h('span.mono', null, `${plain(r.total)} ${u}`)),
      r.exact ? null : h('p.warn-text', null, `Exact load not possible with your plates. Closest below: ${plain(r.total)} ${u} (${plain(r.diff)} ${u} short).`));
  };
  target.addEventListener('input', render); bar.addEventListener('input', render);
  render();
  return openSheet({ title: S.plateCalc, body: () => h('div.stack', null, h('div.grid-2', null, field(`Target (${u})`, target), field(`${S.barWeight} (${u})`, bar)), out, h('p.field-hint', null, `Plates: ${st.plates[u].map(plain).join(', ')} ${u}. Change them in Settings › Workouts.`)) });
}

/** Warm-up calculator: returns sets to insert (kg) or undefined. @param {number|null} workingKg @returns {Promise<{weightKg:number,reps:number}[]|undefined>} */
export function warmupSheet(workingKg) {
  const st = getState().settings;
  const u = /** @type {'kg'|'lb'} */ (st.unit);
  const work = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: workingKg ? plain(fromKg(workingKg, u)) : '', enterkeyhint: 'done', autocomplete: 'off' });
  const list = h('ol.warmup-list', { 'aria-live': 'polite' });
  /** @type {{weight:number,reps:number}[]} */
  let sets = [];
  const render = () => {
    const w = parseNum(work.value);
    sets = w ? warmupSets(w, st.bar[u], st.plates[u], st.warmupLadder) : [];
    mount(list, ...(sets.length ? sets.map((s) => h('li.mono', null, `${plain(s.weight)} ${u} × ${s.reps}`)) : [h('li.muted', null, `Enter your working weight in ${u}.`)]));
  };
  work.addEventListener('input', render);
  render();
  return openSheet({
    title: S.warmupCalc,
    body: (close) => h('div.stack', null, field(`Working weight (${u})`, work), list,
      h('div.sheet-actions', null,
        h('button.btn.btn-primary', { type: 'button', onclick: () => close(sets.length ? sets.map((s) => ({ weightKg: toKg(s.weight, u), reps: s.reps })) : undefined) }, 'Insert warm-up sets'),
        h('button.btn.btn-secondary', { type: 'button', onclick: () => close(undefined) }, S.cancel))),
  });
}
