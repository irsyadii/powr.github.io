// @ts-check
import { h, icon, mount, header, segmented, toggleRow, field, lockup } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, setState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { back, navigate } from '../router.js';
import { actionSheet, confirmSheet, openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { REST_OPTIONS } from '../domain/defaults.js';
import { clock, parseNum, plain } from '../domain/units.js';
import { validateExport } from '../domain/validate.js';
import { workoutsToCsv } from '../domain/csv.js';
import { ONE_RM_FORMULA } from '../domain/oneRm.js';
import { play, unlockAudio } from '../util/audio.js';
import { deliverFile, pickTextFile, stampedName } from '../util/files.js';
import { isPersisted, requestPersist, estimate, bytes, isStandalone } from '../util/storage.js';
import { cacheDiagnostics, repairCache, checkForUpdate, buildVersion, swSupported } from '../util/sw.js';
import { BUILD } from '../build-info.js';
import * as fmt from '../util/format.js';

const SECTIONS = [
  ['workouts', S.secWorkouts, 'workout'], ['sounds', S.secSounds, 'timer'], ['data', S.secData, 'download'],
  ['offline', S.secOffline, 'offline'], ['about', S.secAbout, 'info'],
];

/** @param {HTMLElement} el @param {string|undefined} section */
export function renderSettings(el, section) {
  if (!section) {
    mount(el, header(S.settingsTitle, { back: () => back('/profile') }),
      h('div.screen-pad', null, h('ul.list', { role: 'list' }, ...SECTIONS.map(([id, label, ic]) => h('li', null,
        h('button.list-row', { type: 'button', onclick: () => navigate(`/settings/${id}`) }, icon(ic, { size: 24 }), h('span.row-main', null, h('span.row-title', null, label)), icon('chevronRight', { size: 20, cls: 'row-chev' })))))));
    return;
  }
  const title = SECTIONS.find((s) => s[0] === section)?.[1] || S.settingsTitle;
  const body = h('div.screen-pad.stack');
  mount(el, header(title, { back: () => back('/settings') }), body);
  if (section === 'workouts') workouts(body);
  else if (section === 'sounds') sounds(body);
  else if (section === 'data') data(body);
  else if (section === 'offline') offline(body);
  else if (section === 'about') about(body);
}

const set = (/** @type {Record<string, any>} */ patch) => repo.saveSettings(patch).catch(() => {});

/** @param {HTMLElement} body */
function workouts(body) {
  const st = getState().settings;
  const u = st.unit;
  const plates = h('input.input', { type: 'text', inputmode: 'decimal', value: st.plates[u].map(plain).join(', '), id: 'set-plates' });
  plates.addEventListener('change', () => {
    const list = plates.value.split(/[,\s]+/).map((x) => parseNum(x)).filter((x) => x != null && x > 0);
    if (list.length) set({ plates: { ...getState().settings.plates, [u]: list } });
  });
  const bar = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: plain(st.bar[u]), id: 'set-bar' });
  bar.addEventListener('change', () => { const n = parseNum(bar.value); if (n != null) set({ bar: { ...getState().settings.bar, [u]: n } }); });
  const ladder = h('textarea.input.mono', { rows: 4, id: 'set-ladder' }, st.warmupLadder.map((/** @type {any} */ s) => `${s.pct == null ? 'bar' : `${s.pct}%`} × ${s.reps}`).join('\n'));
  const ladderErr = h('p.error-text', { role: 'alert' });
  ladder.addEventListener('change', () => {
    const steps = [];
    for (const line of ladder.value.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const m = /^(bar|\d{1,2}(?:\.\d+)?\s*%)\s*[×x*]\s*(\d{1,3})$/i.exec(line);
      if (!m) { ladderErr.textContent = `Could not read “${line}”.`; return; }
      steps.push({ pct: /^bar$/i.test(m[1]) ? null : Number(m[1].replace('%', '').trim()), reps: Number(m[2]) });
    }
    ladderErr.textContent = '';
    if (steps.length) set({ warmupLadder: steps });
  });
  const wStep = h('input.input.num-input', { type: 'text', inputmode: 'decimal', value: plain(st.step[u]), id: 'set-wstep' });
  wStep.addEventListener('change', () => { const n = parseNum(wStep.value); if (n) set({ step: { ...getState().settings.step, [u]: n } }); });
  const rStep = h('input.input.num-input', { type: 'text', inputmode: 'numeric', value: String(st.step.reps), id: 'set-rstep' });
  rStep.addEventListener('change', () => { const n = parseNum(rStep.value); if (n) set({ step: { ...getState().settings.step, reps: Math.max(1, Math.round(n)) } }); });
  const rest = h('select.input.select', { id: 'set-rest' }, ...REST_OPTIONS.map((s) => h('option', { value: String(s), selected: s === st.defaultRestSec }, s ? clock(s) : S.off)));
  rest.addEventListener('change', () => set({ defaultRestSec: Number(rest.value) }));
  mount(body,
    h('div.field', null, h('span.field-label', null, S.units), segmented([{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }], u, (v) => set({ unit: v }).then(() => renderSettings(/** @type {HTMLElement} */ (body.parentElement), 'workouts')), S.units)),
    field(S.defaultRest, rest, 'Applies to exercises added from now on.'),
    toggleRow(S.rpeToggle, st.rpe, (v) => set({ rpe: v })),
    h('div.field', null, h('span.field-label', null, S.weekStartsOn), segmented([{ value: '1', label: S.monday }, { value: '0', label: S.sunday }, { value: '6', label: S.saturday }], String(st.weekStart), (v) => set({ weekStart: Number(v) }), S.weekStartsOn)),
    field(`${S.barWeight} (${u})`, bar),
    field(`${S.plateInventory} (${u})`, plates, S.plateInventoryHint),
    field(S.warmupPreset, ladder, S.warmupPresetHint), ladderErr,
    h('div.grid-2', null, field(`${S.weightStep} (${u})`, wStep), field(S.repsStep, rStep)));
}

/** @param {HTMLElement} body */
function sounds(body) {
  const s = getState().settings.sounds;
  const vols = ['high', 'normal', 'low', 'off'].map((v) => ({ value: v, label: S.vol[v] }));
  /** @param {string} key @param {string} label @param {'bell'|'check'|'pr'|null} sample */
  const row = (key, label, sample) => h('div.field', null, h('span.field-label', null, label),
    segmented(vols, s[key], (v) => { set({ sounds: { ...getState().settings.sounds, [key]: v } }); unlockAudio(); if (sample) play(sample === 'bell' ? getState().settings.sounds.timerSound : sample, v); }, label));
  mount(body,
    h('div.field', null, h('span.field-label', null, S.timerSound),
      segmented(['bell', 'beep', 'pulse'].map((v) => ({ value: v, label: S.tones[v] })), s.timerSound, (v) => { set({ sounds: { ...getState().settings.sounds, timerSound: v } }); unlockAudio(); play(/** @type {any} */ (v), getState().settings.sounds.timerVolume === 'off' ? 'normal' : getState().settings.sounds.timerVolume); }, S.timerSound)),
    row('timerVolume', S.timerVolume, 'bell'), row('checkVolume', S.checkSetVolume, 'check'), row('prVolume', S.livePrVolume, 'pr'),
    h('p.field-hint', null, 'Sounds play only while POWR is open and on screen. On iPhone, the silent switch may mute them.'));
}

/* ---------- data ---------- */

export async function exportJson() {
  try {
    const file = await repo.buildExport();
    const r = await deliverFile(stampedName('powr-backup', 'json'), JSON.stringify(file), 'application/json');
    if (r !== 'cancelled') { await repo.markBackedUp(); toast(S.exported, { kind: 'ok' }); }
  } catch { toast(S.exportFailed, { kind: 'error' }); }
}

async function exportCsv() {
  try {
    const all = await repo.allWorkouts();
    await deliverFile(stampedName('powr-sets', 'csv'), workoutsToCsv(all), 'text/csv');
  } catch { toast(S.exportFailed, { kind: 'error' }); }
}

/** @param {string|null} [text] for tests */
export async function importFlow(text) {
  const raw = text ?? await pickTextFile('.json,application/json');
  if (!raw) return;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { toast(S.importFailed('not valid JSON'), { kind: 'error' }); return; }
  const v = validateExport(parsed);
  if (!v.ok) { toast(S.importFailed(v.error), { kind: 'error', ms: 8000 }); return; }
  const mode = await openSheet({
    title: S.importFound,
    body: (close) => h('div.stack', null,
      h('ul.list.compact', null, ...Object.entries(v.counts).map(([k, n]) => h('li.row-between', null, h('span', null, k.charAt(0).toUpperCase() + k.slice(1)), h('span.mono', null, String(n))))),
      h('p.field-hint', null, S.mergeHint), h('p.field-hint', null, S.replaceHint),
      h('div.sheet-actions', null,
        h('button.btn.btn-primary', { type: 'button', onclick: () => close('merge') }, S.merge),
        h('button.btn.btn-danger', { type: 'button', onclick: () => close('replace') }, S.replaceAll))),
  });
  if (!mode) return;
  if (mode === 'replace' && !(await confirmSheet({ title: S.replaceQ, body: S.replaceHint, confirm: S.replaceAll, danger: true }))) return;
  try {
    await repo.importData(v.data, /** @type {'merge'|'replace'} */ (mode));
    toast(S.importDone, { kind: 'ok' });
  } catch (e) { toast(S.importFailed(String(/** @type {any} */ (e)?.message || e)), { kind: 'error' }); }
}

/** @param {HTMLElement} body */
async function data(body) {
  const st = getState();
  const persisted = await isPersisted();
  const est = await estimate();
  const snap = await repo.getMeta('preImportSnapshot').catch(() => null);
  const persistLine = h('p.field-hint', null, persisted == null ? S.notSupported : persisted ? S.persistGranted : S.persistDenied);
  mount(body,
    h('section.card.stack-tight', null,
      h('div.row-between', null, h('span.row-title', null, S.lastBackup), h('span', { class: st.lastBackupAt ? '' : 'warn-text' }, st.lastBackupAt ? fmt.localDateTime(st.lastBackupAt) : S.never)),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: exportJson }, icon('download', { size: 20 }), S.exportJson),
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: exportCsv }, icon('download', { size: 20 }), S.exportCsv),
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => importFlow() }, icon('upload', { size: 20 }), S.importBackup),
      h('p.field-hint', null, S.originWarning)),
    h('section.card.stack-tight', null,
      h('h2.card-title', null, S.storageStatus),
      h('div.row-between', null, h('span', null, S.persistent), h('span.mono', null, persisted == null ? S.unknown : persisted ? S.yes : S.no)),
      persistLine,
      persisted === false ? h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: async () => { const r = await requestPersist(); toast(r ? S.persistGranted : S.persistDenied, { ms: 6000 }); data(body); } }, icon('shield', { size: 20 }), S.requestPersist) : null,
      h('div.row-between', null, h('span', null, S.storageUsage), h('span.mono', null, est ? `${bytes(est.usage)} / ${bytes(est.quota)}` : S.unknown))),
    h('section.card.stack-tight', null,
      h('h2.card-title', null, S.restoreSnapshot),
      h('p.field-hint', null, snap ? S.snapshotTaken(fmt.localDateTime(snap.takenAt)) : S.noSnapshot),
      snap ? h('button.btn.btn-danger.btn-block', { type: 'button', onclick: async () => {
        if (!(await confirmSheet({ title: S.restoreQ, confirm: S.restoreSnapshot, danger: true }))) return;
        try { await repo.restoreSnapshot(); toast(S.restored, { kind: 'ok' }); } catch (e) { toast(S.importFailed(String(e)), { kind: 'error' }); }
      } }, S.restoreSnapshot) : null));
}

/* ---------- offline status ---------- */

/** @param {HTMLElement} body */
export async function offline(body) {
  const st = getState();
  const diag = await cacheDiagnostics();
  const persisted = await isPersisted();
  const est = await estimate();
  const errors = await repo.getErrors();
  const sw = st.sw || {};
  /** @param {string} k @param {any} v @param {boolean} [ok] */
  const row = (k, v, ok) => h('div.diag-row', null, h('span.diag-k', null, k), h('span.diag-v.mono', { class: ok === false ? 'warn-text' : '' }, ok === false ? icon('alert', { size: 16 }) : null, String(v)));
  const complete = diag.missing.length === 0;
  mount(body,
    h('section.card.stack-tight', { dataset: { testid: 'offline-status' } },
      row(S.secureContext, window.isSecureContext ? S.yes : S.no, window.isSecureContext),
      row(S.swState, sw.state || (swSupported() ? S.unknown : S.notSupported), sw.state === 'active' || sw.state === 'waiting'),
      row(S.swScope, sw.scope || '–'),
      row('Controlling this page', sw.controlled ? S.yes : S.no),
      row(S.cacheName, diag.cache),
      row(S.cacheFiles, `${diag.cached} / ${diag.expected}`, complete),
      row(S.standalone, isStandalone() ? S.yes : S.no),
      row(S.persistent, persisted == null ? S.unknown : persisted ? S.yes : S.no),
      row(S.storageUsage, est ? `${bytes(est.usage)} / ${bytes(est.quota)}` : S.unknown),
      row(S.buildVersion, buildVersion()),
      row(S.lastUpdateCheck, st.lastUpdateCheck ? fmt.localDateTime(st.lastUpdateCheck) : S.never)),
    !window.isSecureContext ? h('p.warn-text', null, S.notSecure) : null,
    h('p', { class: complete ? 'ok-text' : 'warn-text', 'data-testid': 'cache-state' }, complete ? S.filesOk : `${S.filesIncomplete}: ${diag.missing.slice(0, 5).join(', ')}${diag.missing.length > 5 ? '…' : ''}`),
    h('div.stack-tight', null,
      !complete && sw.state ? h('button.btn.btn-primary.btn-block', { type: 'button', onclick: async () => { const ok = await repairCache(); toast(ok ? S.filesOk : S.genericError, { kind: ok ? 'ok' : 'error' }); offline(body); } }, icon('refresh', { size: 20 }), S.repair) : null,
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: async () => { await checkForUpdate(true); offline(body); } }, icon('refresh', { size: 20 }), S.checkUpdate)),
    h('section.card.stack-tight', null,
      h('div.row-between', null, h('h2.card-title', null, S.recentErrors), errors.length ? h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { await repo.clearErrors(); offline(body); } }, S.clearErrors) : null),
      errors.length ? h('ol.error-list', null, ...errors.slice().reverse().map((/** @type {any} */ e) => h('li', null, h('span.row-sub', null, fmt.localDateTime(e.at)), h('code.mono.err-msg', null, e.message)))) : h('p.muted', null, S.noErrors)),
    h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => navigate('/recovery') }, S.recovery));
}

/** @param {HTMLElement} body */
function about(body) {
  const lic = h('div.stack-tight');
  mount(body,
    h('div.about-brand', null, lockup(32)),
    h('div.diag-row', null, h('span.diag-k', null, S.version), h('span.diag-v.mono', null, `1.0.0 (${BUILD.version})`)),
    h('section.card.stack-tight', null, h('h2.card-title', null, S.howCalculated),
      h('ul.calc-list', null, ...S.calcText.map((t) => h('li', null, t)), h('li', null, ONE_RM_FORMULA))),
    h('section.card.stack-tight', null, h('h2.card-title', null, S.licences),
      h('p', null, 'Inter, © The Inter Project Authors, SIL Open Font License 1.1.'),
      h('p', null, 'IBM Plex Mono, © IBM Corp., SIL Open Font License 1.1.'),
      h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
        const [a, b] = await Promise.all(['fonts/LICENSE-Inter.txt', 'fonts/LICENSE-IBM-Plex-Mono.txt'].map((p) => fetch(p).then((r) => r.text()).catch(() => '')));
        mount(lic, h('pre.licence', null, a), h('pre.licence', null, b));
      } }, 'Show licence texts'), lic),
    h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => navigate('/recovery') }, S.recovery));
}

export { setState, subscribe, actionSheet };
