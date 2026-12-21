// @ts-check
import { h, icon, mount, lockup, segmented } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState } from '../store/state.js';
import * as repo from '../store/repo.js';
import { navigate } from '../router.js';
import { REST_OPTIONS } from '../domain/defaults.js';
import { clock, parseNum, plain } from '../domain/units.js';
import { isIOS, isAndroid, isStandalone } from '../util/storage.js';
import { offline } from './settings.js';

let step = 1;

/** First run: 3 steps, skippable, no account. @param {HTMLElement} el */
export function renderWelcome(el) {
  const st = getState().settings;
  const finish = async () => { await repo.saveSettings({ onboarded: true }); navigate('/workout', { replace: true }); };
  const nextBtn = h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { if (step < 3) { step++; renderWelcome(el); } else finish(); } }, step < 3 ? S.continue : S.finishSetup);
  let body;
  if (step === 1) {
    body = h('div.stack', null,
      h('div.field', null, h('span.field-label', null, S.units), segmented([{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }], st.unit, (v) => repo.saveSettings({ unit: v }), S.units)),
      h('div.field', null, h('span.field-label', null, S.weekStartsOn), segmented([{ value: '1', label: S.monday }, { value: '0', label: S.sunday }, { value: '6', label: S.saturday }], String(st.weekStart), (v) => repo.saveSettings({ weekStart: Number(v) }), S.weekStartsOn)));
  } else if (step === 2) {
    const rest = h('select.input.select', { id: 'wl-rest' }, ...REST_OPTIONS.map((s) => h('option', { value: String(s), selected: s === st.defaultRestSec }, s ? clock(s) : S.off)));
    rest.addEventListener('change', () => repo.saveSettings({ defaultRestSec: Number(rest.value) }));
    const bar = h('input.input.num-input', { type: 'text', inputmode: 'decimal', id: 'wl-bar', value: plain(st.bar[st.unit]) });
    bar.addEventListener('change', () => { const n = parseNum(bar.value); if (n != null) repo.saveSettings({ bar: { ...getState().settings.bar, [st.unit]: n } }); });
    body = h('div.stack', null,
      h('div.field', null, h('label.field-label', { for: 'wl-rest' }, S.defaultRest), rest),
      h('div.field', null, h('label.field-label', { for: 'wl-bar' }, `${S.barWeight} (${st.unit})`), bar));
  } else {
    const diag = h('div');
    offline(diag);
    const standalone = isStandalone();
    body = h('div.stack', null,
      !window.isSecureContext ? h('p.banner-inline.is-warn', null, icon('alert', { size: 20 }), S.notSecure) : null,
      standalone ? h('p.ok-text', null, icon('check', { size: 20 }), S.installedOk) : null,
      !standalone && isIOS() ? h('section.card.stack-tight', null, h('h2.card-title', null, S.iosInstallTitle),
        h('ol.steps', null, ...S.iosInstallSteps.map((s) => h('li', null, s))), h('p.warn-text', null, S.iosSeparate)) : null,
      !standalone && isAndroid() ? h('section.card', null, h('p', null, S.androidInstall)) : null,
      !standalone && !isIOS() && !isAndroid() ? h('section.card', null, h('p', null, 'On your phone, open this page and add it to the Home Screen, then open POWR from its icon.')) : null,
      h('details.card', null, h('summary', null, S.offlineReadiness), diag));
  }
  mount(el,
    h('div.welcome', null,
      h('div.welcome-head', null, lockup(32), h('p.label', null, S.stepOf(step, 3)), h('h1.screen-title', null, step === 1 ? S.welcomeTitle : step === 2 ? S.defaultRest : S.offlineReadiness), step === 1 ? h('p.muted', null, S.welcomeLead) : null),
      body,
      h('div.welcome-actions', null, nextBtn, h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: finish }, S.skip))));
}
