// @ts-check
/** Keyboard accessory bar docked above the on-screen keyboard for numeric set inputs.
 * Positioned with visualViewport. [K] iOS/Android keyboards differ; if visualViewport is missing it stays at the bottom. */
import { h, icon, mount } from './dom.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import { parseNum, plain } from '../domain/units.js';
import { parseTimeInput } from './workout-editor.js';
import { clock } from '../domain/units.js';

const bar = () => /** @type {HTMLElement} */ (document.getElementById('numeric-bar'));
/** @type {HTMLInputElement|null} */
let target = null;

/** @param {string} kind */
function stepFor(kind) {
  const st = getState().settings;
  if (kind === 'weight') return st.step[st.unit];
  if (kind === 'reps') return st.step.reps;
  if (kind === 'time') return 15;
  if (kind === 'distance') return 0.1;
  return 1;
}

/** @param {number} dir */
function bump(dir) {
  if (!target) return;
  const kind = target.dataset.step || 'reps';
  const step = stepFor(kind);
  if (kind === 'time') {
    const cur = parseTimeInput(target.value || target.placeholder) ?? 0;
    target.value = clock(Math.max(0, cur + dir * step));
  } else {
    const cur = parseNum(target.value || target.placeholder) ?? 0;
    const next = Math.max(0, Math.round((cur + dir * step) * 1000) / 1000);
    target.value = kind === 'reps' ? String(Math.round(next)) : plain(next);
  }
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
}

function next() {
  if (!target) return;
  const root = target.closest('.editor-root') || document;
  const all = /** @type {HTMLInputElement[]} */ ([...root.querySelectorAll('input[data-nav]')]);
  const i = all.indexOf(target);
  if (i >= 0 && i < all.length - 1) all[i + 1].focus(); else target.blur();
}

function position() {
  const el = bar();
  const vv = window.visualViewport;
  const offset = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
  document.documentElement.style.setProperty('--kb-offset', `${Math.round(offset)}px`);
  void el;
}

function render() {
  const kind = target?.dataset.step || 'reps';
  const step = stepFor(kind);
  const label = kind === 'time' ? `${step} s` : kind === 'reps' ? String(step) : plain(step);
  /** Buttons keep focus on the input: pointerdown is prevented. */
  const b = (/** @type {string} */ cls, /** @type {string} */ aria, /** @type {any} */ content, /** @type {() => void} */ fn) =>
    h(`button.kb-btn.${cls}`, { type: 'button', 'aria-label': aria, onpointerdown: (/** @type {Event} */ e) => e.preventDefault(), onmousedown: (/** @type {Event} */ e) => e.preventDefault(), onclick: fn }, content);
  mount(bar(),
    b('kb-minus', S.kbMinus(label), [icon('minus', { size: 20 }), h('span.mono', null, label)], () => bump(-1)),
    b('kb-plus', S.kbPlus(label), [icon('plus', { size: 20 }), h('span.mono', null, label)], () => bump(1)),
    h('span.kb-spacer'),
    b('kb-next', S.kbNext, S.kbNext, next),
    b('kb-done', S.kbDone, S.kbDone, () => target?.blur()));
}

export function initNumericBar() {
  document.addEventListener('focusin', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (t instanceof HTMLInputElement && t.dataset.step) {
      target = t;
      render();
      position();
      bar().hidden = false;
      document.body.classList.add('kb-open');
    }
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      const a = document.activeElement;
      if (!(a instanceof HTMLInputElement && a.dataset.step)) { bar().hidden = true; target = null; document.body.classList.remove('kb-open'); }
    }, 50);
  });
  window.visualViewport?.addEventListener('resize', position);
  window.visualViewport?.addEventListener('scroll', position);
}
