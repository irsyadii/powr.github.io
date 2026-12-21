// @ts-check
import { h, icon } from './dom.js';

const region = () => /** @type {HTMLElement} */ (document.getElementById('toasts'));

/**
 * Show a toast. Never blocks taps outside itself.
 * @param {string|Node} message
 * @param {{kind?:'ok'|'error'|'pr'|'info', action?:{label:string, run:()=>void}, ms?:number, label?:string}} [o]
 */
export function toast(message, o = {}) {
  const kind = o.kind || 'info';
  const el = h('div.toast', { class: `toast-${kind}` },
    kind === 'pr' ? h('span.toast-icon', null, icon('trophy')) : kind === 'error' ? h('span.toast-icon', null, icon('alert')) : null,
    h('div.toast-text', null, o.label ? h('span.toast-label', null, o.label) : null, h('span.toast-msg', null, message)),
    o.action ? h('button.toast-action', { type: 'button', onclick: () => { o.action?.run(); dismiss(); } }, o.action.label) : null);
  if (kind === 'pr') el.append(h('span.toast-sweep', { 'aria-hidden': 'true' }));
  const r = region();
  r.append(el);
  while (r.children.length > 3) r.firstElementChild?.remove();
  requestAnimationFrame(() => el.classList.add('is-in'));
  const t = setTimeout(dismiss, o.ms || (o.action ? 6000 : 3500));
  function dismiss() {
    clearTimeout(t);
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), 200);
  }
  return dismiss;
}
