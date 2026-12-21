// @ts-check
import { h, icon, iconBtn, mount, header } from '../ui/dom.js';
import { S } from '../strings.js';
import { getState, subscribe } from '../store/state.js';
import * as repo from '../store/repo.js';
import { actionSheet, confirmSheet, promptSheet, openSheet } from '../ui/sheet.js';
import { navigate } from '../router.js';
import { startWorkout } from './active.js';
import { draftFromRoutine } from '../domain/draft.js';
import { uuid } from '../util/uuid.js';
import { clock } from '../domain/units.js';
import * as fmt from '../util/format.js';

/** @type {Set<string>} */
const collapsed = new Set();

/** @param {HTMLElement} el */
export function renderWorkoutTab(el) {
  if (!el.dataset.built) {
    el.dataset.built = '1';
    subscribe((s) => s.routines, () => draw(el));
    subscribe((s) => s.folders, () => draw(el));
    subscribe((s) => s.active, () => draw(el));
  }
  draw(el);
}

/** @param {HTMLElement} el */
function draw(el) {
  const st = getState();
  const active = st.active;
  mount(el,
    header(S.workoutTitle),
    h('div.screen-pad.stack', null,
      active ? h('button.card.resume-card', { type: 'button', onclick: () => navigate('/workout/active') },
        h('span.row-main', null, h('span.label', null, S.workoutInProgress), h('span.row-title', null, active.name)), h('span.btn.btn-primary.btn-sm', null, S.resume))
        : h('button.btn.btn-primary.btn-block.btn-lg', { type: 'button', onclick: () => startWorkout() }, icon('plus', { size: 24 }), S.startEmpty),
      h('div.section-head', null,
        h('h2.section-title', null, S.routines),
        h('div.section-actions', null,
          iconBtn('folder', S.manageFolders, { onclick: manageFolders }),
          h('button.btn.btn-secondary.btn-sm', { type: 'button', onclick: () => navigate('/routine/new') }, icon('plus', { size: 20 }), S.newRoutine))),
      routinesList()));
}

function routinesList() {
  const st = getState();
  if (!st.routines.length) return h('div.empty-state.small', null, h('p', null, S.routinesEmpty));
  const groups = [...st.folders.map((/** @type {any} */ f) => ({ id: f.id, name: f.name })), { id: null, name: S.noFolder }];
  return h('div.stack', null, ...groups.map((g) => {
    const items = st.routines.filter((/** @type {any} */ r) => (r.folderId || null) === g.id);
    if (!items.length && g.id === null) return null;
    const key = g.id || '__none';
    const open = !collapsed.has(key);
    const list = h('div.stack-tight', { hidden: !open }, ...items.map(routineCard), !items.length ? h('p.muted.small', null, 'Empty folder') : null);
    return h('section.folder', null,
      st.folders.length ? h('button.folder-head', { type: 'button', 'aria-expanded': String(open), onclick: (/** @type {Event} */ e) => {
        if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key);
        const b = /** @type {HTMLElement} */ (e.currentTarget); b.setAttribute('aria-expanded', String(!collapsed.has(key))); list.hidden = collapsed.has(key);
      } }, icon('folder', { size: 20 }), h('span.truncate', null, g.name), h('span.muted.mono', null, String(items.length)), icon('chevronDown', { size: 20, cls: 'folder-chev' })) : null,
      list);
  }));
}

/** @param {any} r */
function routineCard(r) {
  const st = getState();
  const names = r.exercises.map((/** @type {any} */ x) => st.exercises.get(x.exerciseId)?.name).filter(Boolean);
  return h('div.card.routine-card', null,
    h('div.rc-main', null,
      h('button.rc-title.truncate', { type: 'button', onclick: () => navigate(`/routine/${r.id}`) }, r.name),
      h('p.rc-preview.truncate', null, names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '')),
      h('p.rc-last', null, r.lastPerformedAt ? S.lastPerformed(fmt.relDay(r.lastPerformedAt)) : S.neverPerformed)),
    h('div.rc-actions', null,
      iconBtn('more', `${S.more}: ${r.name}`, { onclick: () => routineMenu(r) }),
      h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => startRoutine(r) }, S.start)));
}

/** @param {any} r */
export function startRoutine(r) {
  const st = getState();
  return startWorkout(draftFromRoutine(uuid, r, st.exercises, st.settings.defaultRestSec));
}

/** @param {any} r */
async function routineMenu(r) {
  const a = await actionSheet({ title: r.name, items: [
    { label: S.edit, value: 'edit', icon: 'edit' },
    { label: S.duplicate, value: 'dup', icon: 'copy' },
    { label: S.moveToFolder, value: 'move', icon: 'folder' },
    { label: S.delete, value: 'del', icon: 'trash', danger: true },
  ] });
  const st = getState();
  if (a === 'edit') navigate(`/routine/${r.id}`);
  if (a === 'dup') await repo.saveRoutine({ ...structuredClone(r), id: uuid(), name: r.name + S.copySuffix, createdAt: 0, lastPerformedAt: undefined, order: st.routines.length });
  if (a === 'move') {
    const f = await actionSheet({ title: S.moveToFolder, items: [{ label: S.noFolder, value: '', checked: !r.folderId }, ...st.folders.map((/** @type {any} */ x) => ({ label: x.name, value: x.id, checked: r.folderId === x.id })), { label: S.newFolder, value: '__new', icon: 'plus' }] });
    if (f === undefined) return;
    let folderId = f || null;
    if (f === '__new') {
      const name = await promptSheet({ title: S.newFolder, label: S.folderName });
      if (!name) return;
      folderId = uuid();
      await repo.saveFolder({ id: folderId, name, order: st.folders.length });
    }
    await repo.saveRoutine({ ...r, folderId });
  }
  if (a === 'del') {
    if (await confirmSheet({ title: S.deleteRoutineQ, body: S.deleteRoutineBody, confirm: S.delete, danger: true })) await repo.deleteRoutine(r.id);
  }
}

async function manageFolders() {
  await openSheet({
    title: S.manageFolders,
    body: () => {
      const wrap = h('div.stack');
      const render = () => {
        const folders = getState().folders;
        mount(wrap,
          h('ul.list', { role: 'list' }, ...folders.map((/** @type {any} */ f, /** @type {number} */ i) => h('li.folder-row', null,
            icon('folder', { size: 20 }), h('span.row-title.truncate', null, f.name),
            iconBtn('arrowUp', `${S.moveUp}: ${f.name}`, { disabled: i === 0, onclick: async () => { const l = [...folders]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; await repo.saveFolderOrder(l); render(); } }),
            iconBtn('arrowDown', `${S.moveDown}: ${f.name}`, { disabled: i === folders.length - 1, onclick: async () => { const l = [...folders]; [l[i + 1], l[i]] = [l[i], l[i + 1]]; await repo.saveFolderOrder(l); render(); } }),
            iconBtn('edit', `${S.rename}: ${f.name}`, { onclick: async () => { const n = await promptSheet({ title: S.rename, label: S.folderName, value: f.name }); if (n) { await repo.saveFolder({ ...f, name: n }); render(); } } }),
            iconBtn('trash', `${S.delete}: ${f.name}`, { onclick: async () => { if (await confirmSheet({ title: S.deleteFolderQ, body: S.deleteFolderBody, confirm: S.delete, danger: true })) { await repo.deleteFolder(f.id); render(); } } })))),
          !folders.length ? h('p.muted', null, 'No folders yet.') : null,
          h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: async () => {
            const n = await promptSheet({ title: S.newFolder, label: S.folderName });
            if (n) { await repo.saveFolder({ id: uuid(), name: n, order: getState().folders.length }); render(); }
          } }, icon('plus', { size: 20 }), S.newFolder));
      };
      render();
      return wrap;
    },
  });
}

export { clock };
