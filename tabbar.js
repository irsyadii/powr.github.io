// @ts-check
import { h, icon, mount } from './dom.js';
import { S } from '../strings.js';
import { navigate } from '../router.js';

export const TABS = [
  { id: 'history', label: S.tabHistory, icon: 'history' },
  { id: 'workout', label: S.tabWorkout, icon: 'workout' },
  { id: 'exercises', label: S.tabExercises, icon: 'exercises' },
  { id: 'profile', label: S.tabProfile, icon: 'profile' },
];

export function renderTabbar() {
  const nav = /** @type {HTMLElement} */ (document.getElementById('tabbar'));
  mount(nav, ...TABS.map((t) => h('a.tab', {
    href: `#/${t.id}`, dataset: { tab: t.id },
    onclick: (/** @type {MouseEvent} */ e) => {
      e.preventDefault();
      if (nav.querySelector(`[data-tab="${t.id}"]`)?.getAttribute('aria-current') === 'page' && document.getElementById('page')?.hidden) {
        scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        return;
      }
      navigate(`/${t.id}`, { replace: true });
    },
  }, h('span.tab-bar', { 'aria-hidden': 'true' }), icon(t.icon), h('span.tab-label', null, t.label))));
}

/** @param {string|null} id */
export function setActiveTab(id) {
  for (const a of document.querySelectorAll('#tabbar .tab')) {
    const on = /** @type {HTMLElement} */ (a).dataset.tab === id;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}
