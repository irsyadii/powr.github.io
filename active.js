// @ts-check
/** Active workout: the full-screen logging layer, rest timer dock, workout bar and finish flow. */
import { h, icon, iconBtn, mount, haptic } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, setState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { createEditor, prValue } from '../ui/workout-editor.js';
import { actionSheet, confirmSheet, openSheet, promptSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { navigate, back, currentPath } from '../router.js';
import { uuid } from '../util/uuid.js';
import { play, unlockAudio } from '../util/audio.js';
import { setWakeLock } from '../util/wakelock.js';
import { exerciseInstance, restAfterCheck, uncheckedCount, doneCount, completeAll, discardUnchecked, toWorkout, routineChanged, routineExercisesFrom, newDraft } from '../domain/draft.js';
import { livePRs } from '../domain/records.js';
import { workoutVolume } from '../domain/volume.js';
import { remainingSec, overdueSec, progress, adjust } from '../domain/timer.js';
import { clock, parseDuration } from '../domain/units.js';
import { plateSheet, warmupSheet } from '../ui/calculators.js';
import { pickExercises } from './exercises.js';
import { openExerciseSheet } from './exercise-detail.js';
import * as fmt from '../util/format.js';

const layer = () => /** @type {HTMLElement} */ (document.getElementById('active'));
/** @type {{draftId:string, editor:ReturnType<typeof createEditor>, nameEl:HTMLElement, elapsedEl:HTMLElement, empty:HTMLElement}|null} */
let view = null;
let wakeNoticeShown = false;

/* ---------- draft state ---------- */

const draft = () => getState().active;

/** Replace the draft: memory first, IndexedDB within 150 ms. @param {any} d @param {{render?:boolean}} [o] */
export function setDraft(d, o = { render: true }) {
  setState({ active: d });
  repo.queueDraft(d);
  if (o.render !== false) view?.editor.update();
  if (view && d) { view.nameEl.textContent = d.name; view.empty.hidden = d.exercises.length > 0; }
}

/** Start a new workout from a prepared draft (or an empty one). @param {any} [d] */
export async function startWorkout(d) {
  if (draft()) {
    toast(S.workoutInProgress, { action: { label: S.resume, run: () => navigate('/workout/active') } });
    return false;
  }
  unlockAudio();
  const nd = d || newDraft(uuid);
  setDraft(nd);
  await repo.flushDraft();
  navigate('/workout/active');
  return true;
}

/* ---------- layer ---------- */

export function showActive() {
  const d = draft();
  const el = layer();
  if (!d) { el.hidden = true; navigate('/workout', { replace: true }); return; }
  if (!view || view.draftId !== d.id) build(d);
  el.hidden = false;
  view?.editor.update();
  tickElapsed();
  ensureWakeLock();
}

export function hideActive() { layer().hidden = true; }

/** @param {any} d */
function build(d) {
  const el = layer();
  const nameEl = h('span.aw-name-text', null, d.name);
  const elapsedEl = h('span.aw-elapsed.mono', { 'aria-label': S.elapsed }, '0:00');
  const body = h('div.aw-body.editor-root');
  const empty = h('div.aw-empty', null, h('p.muted', null, S.emptyWorkoutHint));
  mount(el,
    h('header.aw-header', null,
      iconBtn('chevronDown', S.minimise, { onclick: () => back('/workout'), class: 'tap48' }),
      h('button.aw-name', { type: 'button', onclick: rename }, nameEl, h('span.sr-only', null, `, ${S.rename}, `), elapsedEl),
      h('button.btn.btn-primary.aw-finish', { type: 'button', onclick: finish }, S.finish)),
    h('div.aw-scroll', null,
      body, empty,
      h('div.aw-actions', null,
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: addExercises }, icon('plus', { size: 20 }), S.addExercise),
        h('div.aw-spacer'),
        h('button.btn.btn-danger-text.btn-block', { type: 'button', onclick: cancelWorkout }, S.cancelWorkout))));
  const editor = createEditor(body, {
    mode: 'active',
    get: () => draft(),
    set: (nd, o) => setDraft(nd, o),
    onCheck,
    onUncheck,
    openExercise: (id) => openExerciseSheet(id),
    pickExercises: (o) => pickExercises(o),
    tools: {
      plates: (ex) => plateSheet(lastWeight(ex)),
      warmup: async (ex) => {
        const sets = await warmupSheet(lastWeight(ex));
        if (!sets) return;
        const cur = structuredClone(draft());
        const x = cur.exercises.find((/** @type {any} */ e) => e.id === ex.id);
        if (!x) return;
        x.sets = [...sets.map((s) => ({ id: uuid(), type: 'warmup', weightKg: s.weightKg, reps: s.reps, done: false })), ...x.sets];
        setDraft(cur);
      },
    },
  });
  empty.hidden = d.exercises.length > 0;
  view = { draftId: d.id, editor, nameEl, elapsedEl, empty };
}

/** Heaviest weight entered in this exercise, or the last session's. @param {any} ex */
function lastWeight(ex) {
  const ws = ex.sets.filter((/** @type {any} */ s) => s.type !== 'warmup' && s.weightKg > 0).map((/** @type {any} */ s) => s.weightKg);
  if (ws.length) return Math.max(...ws);
  const prev = getState().records.get(ex.exerciseId)?.last?.sets || [];
  const pw = prev.filter((/** @type {any} */ s) => s.type !== 'warmup' && s.weightKg > 0).map((/** @type {any} */ s) => s.weightKg);
  return pw.length ? Math.max(...pw) : null;
}

async function rename() {
  const d = draft();
  const v = await promptSheet({ title: S.renameWorkout, label: S.workoutName, value: d.name });
  if (v) setDraft({ ...draft(), name: v });
}

async function addExercises() {
  const picked = await pickExercises({ single: false });
  if (!picked?.length) return;
  const d = structuredClone(draft());
  const st = getState();
  for (const ex of picked) {
    const lastNotes = lastNotesFor(ex.id);
    d.exercises.push(exerciseInstance(uuid, ex, st.settings.defaultRestSec, lastNotes));
  }
  setDraft(d);
  requestAnimationFrame(() => {
    const cards = layer().querySelectorAll('.ex-card');
    cards[cards.length - picked.length]?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

/** Notes of the most recent session of an exercise are offered again. @param {string} exerciseId */
function lastNotesFor(exerciseId) {
  return getState().exercises.get(exerciseId)?.lastNotes || '';
}

async function cancelWorkout() {
  const ok = await confirmSheet({ title: S.cancelWorkoutQ, body: S.cancelWorkoutBody, confirm: S.discardWorkout, cancel: S.keepWorkout, danger: true });
  if (!ok) return;
  endWorkoutState();
  await repo.flushDraft();
  navigate('/workout', { replace: true });
}

function endWorkoutState() {
  setState({ active: null });
  repo.queueDraft(null);
  setWakeLock(false);
  view = null;
  mount(layer());
  layer().hidden = true;
}

/* ---------- check / PRs / timer ---------- */

/** @param {any} d @param {number} exIndex @param {number} setIndex */
function onCheck(d, exIndex, setIndex) {
  unlockAudio();
  const st = getState();
  const ex = d.exercises[exIndex];
  const set = ex.sets[setIndex];
  const others = d.exercises.filter((/** @type {any} */ e) => e.exerciseId === ex.exerciseId).flatMap((/** @type {any} */ e) => e.sets).filter((/** @type {any} */ s) => s.id !== set.id);
  const prs = livePRs(ex.typeSnapshot, st.records.get(ex.exerciseId) || null, others, set);
  if (prs.length) {
    play('pr', st.settings.sounds.prVolume);
    haptic([20, 40, 20]);
    for (const p of prs.slice(0, 2)) toast(`${S.prKinds[p.kind]} · ${prValue(p.kind, p.value)}`, { kind: 'pr', label: S.prToast, ms: 4000 });
  } else {
    play('check', st.settings.sounds.checkVolume);
  }
  const sec = restAfterCheck(d.exercises, exIndex, setIndex);
  if (sec > 0) {
    const now = Date.now();
    setDraft({ ...draft(), timer: { endAt: now + sec * 1000, durationSec: sec, exerciseInstanceId: ex.id, setId: set.id } }, { render: false });
  }
}

/** Unchecking or deleting the set that started the rest timer cancels it. @param {any} d */
function onUncheck(d) {
  const t = d?.timer;
  if (!t) return;
  const set = d.exercises.flatMap((/** @type {any} */ e) => e.sets).find((/** @type {any} */ s) => s.id === t.setId);
  if (!set || !set.done) setDraft({ ...draft(), timer: null }, { render: false });
}

/* ---------- finish ---------- */

async function finish() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await new Promise((r) => setTimeout(r, 0));
  let d = draft();
  const unchecked = uncheckedCount(d);
  if (doneCount(d) === 0 && unchecked === 0) { toast(S.needOneSet, { kind: 'error' }); return; }
  if (unchecked > 0) {
    const choice = await actionSheet({
      title: S.setsNotCompleted(unchecked),
      items: [
        { label: S.completeThem, value: 'complete', icon: 'check' },
        { label: S.discardUnchecked, value: 'discard', icon: 'trash', danger: true },
        { label: S.keepEditing, value: 'keep', icon: 'edit' },
      ],
    });
    if (choice === 'complete') d = completeAll(d, Date.now());
    else if (choice === 'discard') d = discardUnchecked(d);
    else return;
    if (doneCount(d) === 0) { toast(S.needOneSet, { kind: 'error' }); return; }
    setDraft(d);
  }
  const saved = await saveSheet(d);
  if (!saved) return;
  navigate(`/summary/${saved.id}`, { replace: true });
}

/** @param {number} ms */
function toLocalInput(ms) {
  const d = new Date(ms);
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** @param {any} d @returns {Promise<any>} */
function saveSheet(d) {
  const now = Date.now();
  const durSec = Math.max(60, Math.round((now - d.startedAt) / 1000));
  const name = h('input.input', { type: 'text', value: d.name, maxlength: 200, autocomplete: 'off', id: 'sv-name' });
  const dur = h('input.input', { type: 'text', inputmode: 'text', value: clock(durSec), id: 'sv-dur', autocomplete: 'off' });
  const start = h('input.input', { type: 'datetime-local', value: toLocalInput(d.startedAt), id: 'sv-start' });
  const notes = h('textarea.input', { rows: 3, maxlength: 10000, id: 'sv-notes' }, d.notes || '');
  const tags = h('input.input', { type: 'text', value: (d.tags || []).join(', '), id: 'sv-tags', autocomplete: 'off' });
  const changed = routineChanged(d);
  const upd = h('input', { type: 'checkbox', id: 'sv-upd' });
  const err = h('p.error-text', { role: 'alert' });
  const vol = workoutVolume(d);
  return openSheet({
    title: S.saveWorkoutTitle, full: true,
    body: (close) => h('form.stack', {
      onsubmit: async (/** @type {Event} */ e) => {
        e.preventDefault();
        const dSec = parseDuration(dur.value) ?? (/^\d+$/.test(dur.value.trim()) ? Number(dur.value) * 60 : null);
        if (dSec == null || dSec <= 0) { err.textContent = S.invalidDuration; return; }
        const startedAt = start.value ? new Date(start.value).getTime() : d.startedAt;
        if (!Number.isFinite(startedAt)) { err.textContent = S.invalidDuration; return; }
        const submit = /** @type {HTMLButtonElement} */ (/** @type {HTMLElement} */ (e.target).querySelector('[type=submit]'));
        submit.disabled = true; submit.textContent = S.saving;
        const w = toWorkout(d, {
          name: name.value.trim() || d.name, startedAt, durationSec: dSec, notes: notes.value.trim(),
          tags: tags.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 30), now: Date.now(),
        });
        try {
          await repo.saveWorkout(w, { clearDraft: true });
          await rememberNotes(w);
          if (changed && upd.checked && d.routineId) {
            const r = getState().routines.find((/** @type {any} */ x) => x.id === d.routineId);
            if (r) await repo.saveRoutine({ ...r, exercises: routineExercisesFrom(d) });
          }
          endWorkoutState();
          maybePersist();
          close(w);
        } catch (ex) {
          submit.disabled = false; submit.textContent = S.saveWorkout;
          err.textContent = S.saveFailed;
        }
      },
    },
    h('div.field', null, h('label.field-label', { for: 'sv-name' }, S.workoutName), name),
    h('div.stat-row', null,
      h('div.stat', null, h('span.label', null, S.volume), h('span.stat-value.mono', null, fmt.volume(vol))),
      h('div.stat', null, h('span.label', null, S.setsDone), h('span.stat-value.mono', null, String(doneCount(d))))),
    h('div.grid-2', null,
      h('div.field', null, h('label.field-label', { for: 'sv-dur' }, S.duration), dur, h('p.field-hint', null, S.durationHint)),
      h('div.field', null, h('label.field-label', { for: 'sv-start' }, S.startTime), start)),
    h('div.field', null, h('label.field-label', { for: 'sv-notes' }, S.notes), notes),
    h('div.field', null, h('label.field-label', { for: 'sv-tags' }, S.tags), tags, h('p.field-hint', null, S.tagsHint)),
    changed && d.routineId ? h('label.check-row', { for: 'sv-upd' }, upd, h('span', null, h('span.row-label', null, S.updateRoutine), h('span.field-hint', null, S.updateRoutineHint))) : null,
    err,
    h('button.btn.btn-primary.btn-block', { type: 'submit' }, S.saveWorkout)),
  });
}

/** Exercise notes persist and are offered next time (stored on the derived record cache). @param {any} w */
async function rememberNotes(w) {
  for (const ex of w.exercises) {
    const lib = getState().exercises.get(ex.exerciseId);
    if (lib && (lib.lastNotes || '') !== (ex.notes || '')) await repo.setLastNotes(ex.exerciseId, ex.notes || '').catch(() => {});
  }
}

let persistAsked = false;
async function maybePersist() {
  if (persistAsked) return;
  persistAsked = true;
  const { requestPersist, isPersisted } = await import('../util/storage.js');
  if (!(await isPersisted())) await requestPersist();
}

async function ensureWakeLock() {
  const ok = await setWakeLock(true);
  if (!ok && !wakeNoticeShown) { wakeNoticeShown = true; toast(S.wakeLockNotice, { ms: 5000 }); }
}

/* ---------- elapsed clock, rest dock, workout bar ---------- */

let tickHandle = 0;
/** @type {{text:string, until:number}|null} */
let finishedMsg = null;

function tickElapsed() {
  const d = draft();
  const sec = d ? Math.max(0, Math.floor((Date.now() - d.startedAt) / 1000)) : 0;
  if (view) view.elapsedEl.textContent = clock(sec);
  renderBar(sec);
  renderDock();
}

function loop() {
  clearInterval(tickHandle);
  if (document.visibilityState !== 'visible' || !draft()) return;
  tickHandle = /** @type {any} */ (setInterval(tickElapsed, 250));
}

function renderBar(sec) {
  const bar = /** @type {HTMLElement} */ (document.getElementById('workout-bar'));
  const d = draft();
  const show = !!d && !currentPath().startsWith('/workout/active') && !currentPath().startsWith('/summary');
  if (bar.hidden !== !show) bar.hidden = !show;
  if (!show) return;
  if (!bar.firstChild) {
    bar.append(h('button.wb-btn', { type: 'button', onclick: () => navigate('/workout/active'), 'aria-label': S.workoutBar },
      h('span.wb-dot', { 'aria-hidden': 'true' }),
      h('span.wb-name'), h('span.wb-time.mono'), h('span.wb-rest.mono'), icon('chevronUp', { size: 20 })));
  }
  /** @type {HTMLElement} */ (bar.querySelector('.wb-name')).textContent = d.name;
  /** @type {HTMLElement} */ (bar.querySelector('.wb-time')).textContent = clock(sec);
  const t = d.timer;
  const restEl = /** @type {HTMLElement} */ (bar.querySelector('.wb-rest'));
  const rt = t ? `${S.restLabel(clock(remainingSec(t.endAt, Date.now())))}` : '';
  if (restEl.textContent !== rt) restEl.textContent = rt;
}

function renderDock() {
  const dock = /** @type {HTMLElement} */ (document.getElementById('rest-dock'));
  const d = draft();
  const t = d?.timer;
  const now = Date.now();
  if (!t && !(finishedMsg && finishedMsg.until > now)) { if (!dock.hidden) { dock.hidden = true; } return; }
  if (!dock.firstChild) {
    dock.append(
      h('div.rd-progress', { 'aria-hidden': 'true' }, h('div.rd-fill')),
      h('div.rd-row', null,
        h('button.rd-btn', { type: 'button', 'aria-label': S.restMinus, dataset: { a: 'minus' } }, '−15'),
        h('div.rd-time.mono', { role: 'timer', 'aria-live': 'off' }),
        h('button.rd-btn', { type: 'button', 'aria-label': S.restPlus, dataset: { a: 'plus' } }, '+15'),
        h('button.rd-btn.rd-skip', { type: 'button', dataset: { a: 'skip' } }, S.skipRest)));
    dock.addEventListener('click', (e) => {
      const a = /** @type {HTMLElement} */ (e.target).closest('[data-a]')?.getAttribute('data-a');
      const cur = draft();
      if (!a) return;
      if (a === 'skip' || !cur?.timer) { finishedMsg = null; if (cur) setDraft({ ...cur, timer: null }, { render: false }); renderDock(); return; }
      setDraft({ ...cur, timer: adjust(cur.timer, a === 'plus' ? 15 : -15, Date.now()) }, { render: false });
      renderDock();
    });
  }
  dock.hidden = false;
  const timeEl = /** @type {HTMLElement} */ (dock.querySelector('.rd-time'));
  const fill = /** @type {HTMLElement} */ (dock.querySelector('.rd-fill'));
  const btns = dock.querySelectorAll('[data-a=minus],[data-a=plus]');
  if (t) {
    const left = remainingSec(t.endAt, now);
    if (left > 0) {
      dock.classList.remove('is-finished');
      btns.forEach((b) => { /** @type {HTMLButtonElement} */ (b).disabled = false; });
      const txt = clock(left);
      if (timeEl.textContent !== txt) timeEl.textContent = txt;
      fill.style.setProperty('--p', String(progress(t, now)));
      return;
    }
    // Expired.
    const late = overdueSec(t.endAt, now);
    if (late <= 2) {
      play(/** @type {any} */ (getState().settings.sounds.timerSound), getState().settings.sounds.timerVolume);
      haptic([200, 100, 200]);
      finishedMsg = { text: S.restFinished, until: now + 4000 };
    } else {
      finishedMsg = { text: S.restFinishedAgo(clock(late)), until: now + 8000 };
    }
    setDraft({ ...draft(), timer: null }, { render: false });
  }
  if (finishedMsg) {
    dock.classList.add('is-finished');
    btns.forEach((b) => { /** @type {HTMLButtonElement} */ (b).disabled = true; });
    if (timeEl.textContent !== finishedMsg.text) timeEl.textContent = finishedMsg.text;
    fill.style.setProperty('--p', '1');
  }
}

export function initActiveRuntime() {
  subscribe((s) => s.active, (d) => {
    if (d && !tickHandle) loop();
    if (!d) { clearInterval(tickHandle); tickHandle = 0; }
    tickElapsed();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { repo.flushDraft(); clearInterval(tickHandle); tickHandle = 0; return; }
    tickElapsed();
    loop();
  });
  addEventListener('hashchange', () => tickElapsed());
  addEventListener('popstate', () => tickElapsed());
  // Keep the dock height in a CSS variable so content can pad for it.
  const dockEl = /** @type {HTMLElement} */ (document.getElementById('dock'));
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${dockEl.offsetHeight}px`)).observe(dockEl);
  loop();
  tickElapsed();
}
