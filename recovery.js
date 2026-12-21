// @ts-check
import { h, mount, header } from '../ui/dom.js';
import { S } from '../strings.js';
import { back } from '../router.js';
import { getState } from '../store/state.js';
import { unregisterAndClear } from '../util/sw.js';

/** Kill switch. Works offline: it only uses navigator.serviceWorker and CacheStorage, never IndexedDB.
 * @param {HTMLElement} el */
export function renderRecovery(el) {
  const status = h('p', { role: 'status' });
  mount(el, header(S.recoveryTitle, { back: () => back('/settings/offline') }),
    h('div.screen-pad.stack', null,
      h('p', null, S.recoveryBody),
      getState().active ? h('p.warn-text', null, 'A workout is in progress. It is stored on the device and will be restored after reload.') : null,
      h('button.btn.btn-danger.btn-block', { type: 'button', 'data-testid': 'kill-switch', onclick: async (/** @type {Event} */ e) => {
        const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
        b.disabled = true;
        try { await unregisterAndClear(); status.textContent = S.recoveryDone; }
        catch (err) { status.textContent = `${S.genericError} ${String(err)}`; b.disabled = false; }
      } }, S.recoveryAction),
      status,
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => location.reload() }, S.reload)));
}
