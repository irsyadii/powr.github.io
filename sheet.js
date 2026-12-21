// @ts-check
/** Bottom sheets on <dialog>: showModal() makes the page inert (focus trap), Escape closes,
 * focus is restored on close, and each sheet owns a history entry so Android Back closes it. */
import { h, iconBtn, mount } from './dom.js';
import { pushEntry, historyBack, historyState, onPop, historyIdle } from '../router.js';
import { S } from '../strings.js';

/** @type {{id:string, dialog:HTMLDialogElement, finish:(r:any, viaPop:boolean)=>void}[]} */
const stack = [];
let seq = 0;

onPop((state) => {
  // Close every sheet whose history entry is no longer current.
  while (stack.length && stack[stack.length - 1].id !== state?.sheet) stack[stack.length - 1].finish(undefined, true);
});

/**
 * @template T
 * @param {{title?:string, body:(close:(r?:T)=>void)=>any, full?:boolean, className?:string, label?:string}} o
 * @returns {Promise<T|undefined>}
 */
export async function openSheet(o) {
  await historyIdle();
  const id = `sheet-${++seq}`;
  const prevFocus = /** @type {HTMLElement|null} */ (document.activeElement);
  const titleId = `${id}-title`;
  const dialog = /** @type {HTMLDialogElement} */ (h('dialog.sheet', { class: `${o.full ? 'sheet-full ' : ''}${o.className || ''}`, 'aria-labelledby': o.title ? titleId : null, 'aria-label': o.title ? null : (o.label || null) }));
  /** @type {(r:any)=>void} */
  let resolve = () => {};
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  const entry = {
    id, dialog,
    finish: (/** @type {any} */ r, /** @type {boolean} */ viaPop) => {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      // Close immediately: a modal dialog keeps the page inert, so an exit animation would swallow taps.
      try { dialog.close(); } catch { /* */ }
      dialog.remove();
      if (prevFocus && document.contains(prevFocus)) { try { prevFocus.focus({ preventScroll: true }); } catch { /* */ } }
      if (!viaPop && historyState().sheet === id) historyBack().then(() => resolve(r)); else resolve(r);
    },
  };
  const close = (/** @type {any} */ r) => entry.finish(r, false);
  const body = h('div.sheet-body');
  mount(dialog,
    h('div.sheet-grabber', { 'aria-hidden': 'true' }),
    o.title ? h('div.sheet-head', null, h('h2.sheet-title', { id: titleId }, o.title), iconBtn('x', S.close, { onclick: () => close(undefined) })) : null,
    body);
  mount(body, o.body(close));
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(undefined); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(undefined); });
  document.body.append(dialog);
  stack.push(entry);
  await pushEntry({ sheet: id });
  dialog.showModal();
  // Focus the first field if any, else the dialog itself (not the close button, to avoid an accidental tap target).
  const first = /** @type {HTMLElement|null} */ (body.querySelector('[autofocus], input:not([type=hidden]), textarea'));
  if (first && !o.full) first.focus({ preventScroll: true }); else { dialog.tabIndex = -1; dialog.focus({ preventScroll: true }); }
  return /** @type {Promise<T|undefined>} */ (result);
}

/** Close all sheets (e.g. on route change). */
export function closeAllSheets() {
  for (const s of [...stack].reverse()) s.finish(undefined, true);
}
export const sheetOpen = () => stack.length > 0;

/** @param {{title:string, body?:string, confirm:string, danger?:boolean, cancel?:string}} o @returns {Promise<boolean>} */
export async function confirmSheet(o) {
  const r = await openSheet({
    title: o.title,
    body: (close) => h('div.stack', null,
      o.body ? h('p.sheet-text', null, o.body) : null,
      h('div.sheet-actions', null,
        h('button.btn', { type: 'button', class: o.danger ? 'btn-danger' : 'btn-primary', onclick: () => close(true) }, o.confirm),
        h('button.btn.btn-secondary', { type: 'button', onclick: () => close(false) }, o.cancel || S.cancel))),
  });
  return r === true;
}

/**
 * @template T
 * @param {{title:string, text?:string, items:{label:string, value:T, icon?:string, danger?:boolean, checked?:boolean, hint?:string}[]}} o
 * @returns {Promise<T|undefined>}
 */
export function actionSheet(o) {
  return openSheet({
    title: o.title,
    body: (close) => h('div.stack', null,
      o.text ? h('p.sheet-text', null, o.text) : null,
      h('ul.action-list', { role: 'list' }, ...o.items.map((it) => h('li', null,
        h('button.action-item', { type: 'button', class: `${it.danger ? 'is-danger' : ''}${it.checked ? ' is-checked' : ''}`, 'aria-current': it.checked ? 'true' : null, onclick: () => close(it.value) },
          it.icon ? h('span.action-icon', null, iconOf(it.icon)) : null,
          h('span.action-text', null, h('span.action-label', null, it.label), it.hint ? h('span.action-hint', null, it.hint) : null),
          it.checked ? h('span.action-check', null, iconOf('check')) : null))))),
  });
}

/** @param {string} name */
function iconOf(name) { const b = iconBtn(name, ''); return b.firstChild; }

/** @param {{title:string, label:string, value?:string, placeholder?:string, confirm?:string, maxLength?:number}} o @returns {Promise<string|null>} */
export async function promptSheet(o) {
  const input = h('input.input', { type: 'text', value: o.value || '', placeholder: o.placeholder || '', maxlength: o.maxLength || 200, enterkeyhint: 'done', autocomplete: 'off' });
  const r = await openSheet({
    title: o.title,
    body: (close) => {
      const form = h('form.stack', { onsubmit: (/** @type {Event} */ e) => { e.preventDefault(); close(input.value.trim()); } },
        h('label.field-label', { for: (input.id = `p-${seq}`) }, o.label), input,
        h('div.sheet-actions', null, h('button.btn.btn-primary', { type: 'submit' }, o.confirm || S.save), h('button.btn.btn-secondary', { type: 'button', onclick: () => close(null) }, S.cancel)));
      return form;
    },
  });
  return typeof r === 'string' ? r : null;
}
