// @ts-check
/** POWR entry point: boot, routing between tabs / pages / the active-workout layer, banners, updates. */
import { h, icon, mount, plateMark } from './ui/dom.js';
import { S } from './strings.js';
import { getState, setState, subscribe, setErrorReporter } from './store/state.js';
import * as repo from './store/repo.js';
import { setVersionChangeHandler } from './store/db.js';
import { defaultSettings } from './domain/defaults.js';
import { startRouter, navigate, currentPath } from './router.js';
import { renderTabbar, setActiveTab } from './ui/tabbar.js';
import { initNumericBar } from './ui/numeric-bar.js';
import { toast } from './ui/toast.js';
import { registerSW, checkForUpdate, applyUpdate } from './util/sw.js';
import { requestPersist, isPersisted } from './util/storage.js';
import { showActive, hideActive, initActiveRuntime } from './screens/active.js';
import { renderHistoryTab, renderWorkoutDetail, renderSummary } from './screens/history.js';
import { renderWorkoutTab } from './screens/workout.js';
import { renderExercisesTab } from './screens/exercises.js';
import { renderExerciseDetail } from './screens/exercise-detail.js';
import { renderRoutineEditor } from './screens/routine-editor.js';
import { renderProfileTab, backupOverdue } from './screens/profile.js';
import { renderSettings, exportJson } from './screens/settings.js';
import { renderRecovery } from './screens/recovery.js';
import { renderWelcome } from './screens/welcome.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const TAB_IDS = ['history', 'workout', 'exercises', 'profile'];
/** @type {Record<string, number>} */
const tabScroll = {};
let currentTab = '';

/* ---------- error boundary ---------- */
function logError(/** @type {any} */ err) {
  const message = String(err?.message || err).slice(0, 500);
  const stack = String(err?.stack || '').slice(0, 1500);
  console.error(err);
  repo.logError({ message, stack, at: Date.now() });
}
addEventListener('error', (e) => logError(e.error || e.message));
addEventListener('unhandledrejection', (e) => logError(e.reason));
setErrorReporter(logError);

/* ---------- routing ---------- */

/** @param {string} path */
function route(path) {
  const parts = path.split('/').filter(Boolean);
  const [a, b] = parts;
  const page = $('page');
  const st = getState();
  if (!st.settings) return;

  if (!a) { navigate(st.active ? '/workout/active' : '/workout', { replace: true }); return; }

  // Active workout layer
  if (a === 'workout' && b === 'active') {
    showTab('workout');
    page.hidden = true; mount(page);
    showActive();
    setChrome({ tabbar: false, layer: true });
    return;
  }
  hideActive();

  if (TAB_IDS.includes(a) && !b) {
    page.hidden = true; mount(page);
    setChrome({ tabbar: true, layer: false });
    showTab(a);
    return;
  }

  // Pages over the current tab
  const tabFor = /** @type {Record<string,string>} */ ({ history: 'history', summary: 'history', exercise: 'exercises', routine: 'workout', settings: 'profile', recovery: 'profile', welcome: 'workout' });
  showTab(tabFor[a] || 'workout', false);
  page.hidden = false;
  page.scrollTop = 0;
  const fullscreen = ['welcome', 'summary', 'recovery'].includes(a);
  setChrome({ tabbar: !fullscreen, layer: true });
  if (a === 'history' && b) renderWorkoutDetail(page, b);
  else if (a === 'summary' && b) renderSummary(page, b);
  else if (a === 'exercise' && b) renderExerciseDetail(page, b);
  else if (a === 'routine') renderRoutineEditor(page, b === 'new' ? null : b || null);
  else if (a === 'settings') renderSettings(page, b);
  else if (a === 'recovery') renderRecovery(page);
  else if (a === 'welcome') renderWelcome(page);
  else { navigate('/workout', { replace: true }); }
}

/** @param {{tabbar:boolean, layer:boolean}} o */
function setChrome(o) {
  document.body.classList.toggle('no-tabbar', !o.tabbar);
  document.body.classList.toggle('layer-open', o.layer);
  const tabs = $('tabs');
  if (o.layer) { tabs.setAttribute('inert', ''); tabs.setAttribute('aria-hidden', 'true'); }
  else { tabs.removeAttribute('inert'); tabs.removeAttribute('aria-hidden'); }
}

/** @param {string} id @param {boolean} [render] */
function showTab(id, render = true) {
  if (currentTab !== id) {
    if (currentTab) tabScroll[currentTab] = scrollY;
    for (const t of TAB_IDS) $(`tab-${t}`).hidden = t !== id;
    currentTab = id;
    setActiveTab(id);
    render = true;
    requestAnimationFrame(() => scrollTo(0, tabScroll[id] || 0));
  }
  if (!render) return;
  const el = $(`tab-${id}`);
  if (id === 'history') renderHistoryTab(el);
  else if (id === 'workout') renderWorkoutTab(el);
  else if (id === 'exercises') renderExercisesTab(el);
  else if (id === 'profile') renderProfileTab(el);
}

/* ---------- banners ---------- */

async function renderBanners() {
  const st = getState();
  const el = $('banners');
  const items = [];
  if (!window.isSecureContext) items.push(h('div.banner.is-warn', { role: 'alert' }, icon('alert', { size: 20 }), h('span', null, S.notSecure)));
  if (st.readOnly) items.push(h('div.banner.is-error', { role: 'alert' }, icon('alert', { size: 20 }), h('span', null, S.readOnlyTitle)));
  if (st.saveError) items.push(h('div.banner.is-error', { role: 'alert' }, icon('alert', { size: 20 }), h('span', null, S.saveFailed), h('button.banner-btn', { type: 'button', onclick: exportJson }, S.exportNow)));
  if (st.sw?.updateReady && st.active) items.push(h('div.banner', { role: 'status' }, icon('refresh', { size: 20 }), h('span', null, S.updateDeferred)));
  if (!st.readOnly && st.workoutCount > 0 && Date.now() > (st.settings?.backupSnoozeUntil || 0)) {
    const all = await repo.allWorkouts();
    if (backupOverdue(all)) items.push(h('div.banner', { role: 'status' }, icon('download', { size: 20 }), h('span', null, S.backupReminder),
      h('button.banner-btn', { type: 'button', onclick: exportJson }, S.backupNow),
      h('button.banner-btn.is-quiet', { type: 'button', onclick: () => repo.saveSettings({ backupSnoozeUntil: Date.now() + 3 * 86400000 }) }, S.dismiss)));
  }
  mount(el, ...items);
}

/* ---------- boot ---------- */

async function boot() {
  renderTabbar();
  initNumericBar();
  setVersionChangeHandler(() => toast('POWR was updated in another tab. Reload to continue.', { ms: 10000, action: { label: S.reload, run: () => location.reload() } }));
  try {
    await repo.boot();
  } catch (err) {
    logError(err);
    const ok = await readOnlyGate(err);
    if (!ok) return;
  }
  $('boot').remove();
  initActiveRuntime();
  registerSW();

  startRouter(route);
  performance.mark('powr-interactive');
  const st = getState();
  if (st.active && !currentPath().startsWith('/workout/active')) navigate('/workout/active', { replace: true });
  else if (!st.settings.onboarded && !st.readOnly && !currentPath().startsWith('/recovery')) navigate('/welcome', { replace: true });

  for (const sel of [(/** @type {any} */ s) => s.saveError, (/** @type {any} */ s) => s.sw?.updateReady, (/** @type {any} */ s) => s.active, (/** @type {any} */ s) => s.lastBackupAt, (/** @type {any} */ s) => s.workoutCount, (/** @type {any} */ s) => s.settings?.backupSnoozeUntil]) subscribe(sel, () => renderBanners());
  renderBanners();

  // Updates: never while a workout is in progress.
  let updateToastShown = false;
  const offerUpdate = () => {
    const s = getState();
    if (!s.sw?.updateReady || s.active || updateToastShown) return;
    updateToastShown = true;
    toast(S.updateReady, { action: { label: S.updateApply, run: () => { if (!getState().active) applyUpdate(); } }, ms: 15000 });
  };
  subscribe((s) => s.sw?.updateReady, offerUpdate);
  subscribe((s) => s.active, offerUpdate);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });

  // Persistent storage: ask on start until granted (after the first saved workout), at most once per session.
  if (st.workoutCount > 0 && (await isPersisted()) === false) requestPersist();

  // Hide repeat tabs' state etc.
  void plateMark;
}

/** IndexedDB unavailable: explain, offer a read-only session with in-memory state. @param {any} err */
function readOnlyGate(err) {
  const page = $('page');
  $('boot').remove();
  page.hidden = false;
  document.body.classList.add('no-tabbar', 'layer-open');
  return new Promise((resolve) => {
    mount(page, h('div.screen-pad.stack.readonly-gate', null,
      plateMark(64),
      h('h1.screen-title', null, S.readOnlyTitle),
      h('p', null, S.readOnlyBody),
      h('p.row-sub.mono', null, String(err?.message || err)),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => {
        setState({
          readOnly: true, settings: { ...defaultSettings(), onboarded: true }, active: null, lastBackupAt: null,
          exercises: new Map(), folders: [], routines: [], records: new Map(), measurements: [], workoutCount: 0, dataVersion: 1,
        });
        import('./domain/seed.js').then(({ SEED_EXERCISES }) => {
          setState({ exercises: new Map(SEED_EXERCISES.map((s) => [`seed-${s.seedId}`, { ...s, id: `seed-${s.seedId}`, nameLower: s.name.toLowerCase(), isCustom: false, archived: false, notes: '', restSec: null }])) });
        });
        document.body.classList.remove('no-tabbar', 'layer-open');
        page.hidden = true;
        resolve(true);
      } }, S.continueReadOnly),
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => location.reload() }, S.retry)));
    // Make the boot node removal idempotent for the caller.
    const dummy = document.createElement('div'); dummy.id = 'boot'; document.body.append(dummy);
  });
}

boot();
