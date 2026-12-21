// @ts-check
import { icon } from './icons.js';
export { icon };

/**
 * Hyperscript. h('button.btn.primary', {onclick, 'aria-label': 'x'}, 'Text', child)
 * Text children are always set as text (never parsed as HTML).
 * @param {string} sel @param {Record<string, any>|null} [props] @param {...any} children
 * @returns {any}
 */
export function h(sel, props, ...children) {
  const m = /^([a-z0-9-]+)?((?:\.[\w-]+)*)(?:#([\w-]+))?/i.exec(sel) || [];
  const el = document.createElement(m[1] || 'div');
  if (m[2]) el.className = m[2].slice(1).split('.').join(' ');
  if (m[3]) el.id = m[3];
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = [el.className, v].filter(Boolean).join(' ');
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden' || k === 'open') /** @type {any} */ (el)[k] = v;
      else if (k === 'ref' && typeof v === 'function') v(el);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

/** @param {Element} el @param {any[]} children */
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.append(c);
    else el.append(document.createTextNode(String(c)));
  }
}

/** Replace all children. @param {Element} el @param {...any} children */
export function mount(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

/** @param {string} sel @param {ParentNode} [root] @returns {any} */
export const qs = (sel, root = document) => root.querySelector(sel);
/** @param {string} sel @param {ParentNode} [root] @returns {any[]} */
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Icon-only button with an accessible label. @param {string} name @param {string} label @param {Record<string,any>} [props] */
export function iconBtn(name, label, props = {}) {
  const { class: cls, ...rest } = props;
  return h('button.icon-btn', { type: 'button', 'aria-label': label, title: label, class: cls, ...rest }, icon(name));
}

/** Screen header with a visible Back control. @param {string} title @param {{back?:()=>void, actions?:any[], sub?:any}} [o] */
export function header(title, o = {}) {
  return h('header.screen-header', null,
    o.back ? iconBtn('chevronLeft', 'Back', { onclick: o.back, class: 'back-btn' }) : null,
    h('div.screen-title-wrap', null, h('h1.screen-title', null, title), o.sub ? h('div.screen-sub', null, o.sub) : null),
    h('div.header-actions', null, ...(o.actions || [])));
}

/** Labelled form field. @param {string} label @param {Element} control @param {string} [hint] */
export function field(label, control, hint) {
  const id = control.id || (control.id = `f-${Math.random().toString(36).slice(2, 9)}`);
  return h('div.field', null, h('label.field-label', { for: id }, label), control, hint ? h('p.field-hint', null, hint) : null);
}

/** Segmented control. @param {{value:string,label:string}[]} options @param {string} value @param {(v:string)=>void} onChange @param {string} label */
export function segmented(options, value, onChange, label) {
  const wrap = h('div.segmented', { role: 'radiogroup', 'aria-label': label });
  const render = (/** @type {string} */ v) => {
    mount(wrap, ...options.map((o) => h('button.seg', {
      type: 'button', role: 'radio', 'aria-checked': String(o.value === v), class: o.value === v ? 'is-on' : '',
      onclick: () => { render(o.value); onChange(o.value); },
    }, o.label)));
  };
  render(value);
  return wrap;
}

/** Toggle switch row. @param {string} label @param {boolean} on @param {(v:boolean)=>void} onChange */
export function toggleRow(label, on, onChange) {
  const btn = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(on) }, h('span.switch-knob'));
  const row = h('div.row.toggle-row', null, h('span.row-label', null, label), btn);
  btn.addEventListener('click', () => {
    const v = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(v));
    onChange(v);
  });
  return row;
}

/** Normalise for diacritics-insensitive search. @param {string} s */
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Haptic tick where supported (Android). Never required. @param {number|number[]} pattern */
export function haptic(pattern = 10) {
  try { if ('vibrate' in navigator) navigator.vibrate(pattern); } catch { /* unsupported */ }
}

/** Visually hidden text for screen readers. @param {string} text */
export const sr = (text) => h('span.sr-only', null, text);

/** Plate mark image (verbatim brand asset). @param {number} size */
export const plateMark = (size = 64) => h('img.plate-mark', { src: 'svg/mark-plate-on-dark.svg', alt: '', width: size, height: size });
/** Horizontal lockup on dark (verbatim brand asset). @param {number} height */
export const lockup = (height = 24) => h('img.lockup', { src: 'svg/logo-horizontal-on-dark.svg', alt: 'POWR', height, width: Math.round(height * 398 / 104) });
