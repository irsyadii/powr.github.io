// @ts-check
/** Hand-written SVG charts. Lime marks the single highlighted series; others use --text-2 dashed.
 * Every chart has a visually hidden data table for screen readers. */
import { h } from './dom.js';
import { S } from '../strings.js';

const NS = 'http://www.w3.org/2000/svg';
/** @param {string} tag @param {Record<string, any>} attrs */
function s(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  return el;
}

/** "Nice" axis maximum. @param {number} v */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** "Nice" tick step (1, 2, 2.5, 5 × 10^n). @param {number} v */
function niceStep(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/**
 * Line chart over time with tap-to-inspect crosshair.
 * @param {{x:number, y:number, label?:string}[]} pts sorted by x
 * @param {{title:string, yFmt:(v:number)=>string, xFmt:(v:number)=>string, zero?:boolean}} o
 */
export function lineChart(pts, o) {
  const W = 340, H = 180, L = 44, R = 12, T = 12, B = 26;
  const wrap = h('figure.chart');
  if (!pts.length) { wrap.append(h('p.muted', null, S.noData)); return wrap; }
  let min = o.zero ? 0 : Math.min(...pts.map((p) => p.y));
  let max = Math.max(...pts.map((p) => p.y));
  let step = 0;
  if (!o.zero) {
    const pad = (max - min) * 0.1 || Math.max(1, max * 0.05);
    step = niceStep((max - min + 2 * pad) / 3);
    min = Math.max(0, Math.floor((min - pad) / step) * step);
    max = min + step * 3;
    while (max < Math.max(...pts.map((p) => p.y))) max += step;
  } else max = niceMax(max);
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x;
  const X = (/** @type {number} */ x) => L + (x1 === x0 ? (W - L - R) / 2 : ((x - x0) / (x1 - x0)) * (W - L - R));
  const Y = (/** @type {number} */ y) => T + (1 - (y - min) / (max - min || 1)) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': o.title });
  const ticks = step ? Math.round((max - min) / step) : 3;
  for (let i = 0; i <= ticks; i++) {
    const v = min + ((max - min) * i) / ticks;
    svg.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'chart-grid' }));
    const t = s('text', { x: L - 6, y: Y(v) + 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = o.yFmt(v); svg.append(t);
  }
  const xl = s('text', { x: L, y: H - 6, class: 'chart-label' }); xl.textContent = o.xFmt(x0); svg.append(xl);
  if (x1 !== x0) { const xr = s('text', { x: W - R, y: H - 6, class: 'chart-label', 'text-anchor': 'end' }); xr.textContent = o.xFmt(x1); svg.append(xr); }
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  svg.append(s('path', { d, class: 'chart-line' }));
  for (const p of pts) svg.append(s('rect', { x: X(p.x) - 3, y: Y(p.y) - 3, width: 6, height: 6, class: 'chart-dot' }));
  const cross = s('g', { class: 'chart-cross', visibility: 'hidden' });
  const vline = s('line', { y1: T, y2: H - B, class: 'chart-cross-line' });
  const tipBg = s('rect', { rx: 4, height: 22, class: 'chart-tip-bg' });
  const tip = s('text', { class: 'chart-tip', y: T + 15 });
  cross.append(vline, tipBg, tip);
  svg.append(cross);
  const pick = (/** @type {PointerEvent} */ e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = pts[0];
    for (const p of pts) if (Math.abs(X(p.x) - px) < Math.abs(X(best.x) - px)) best = p;
    const cx = X(best.x);
    vline.setAttribute('x1', String(cx)); vline.setAttribute('x2', String(cx));
    tip.textContent = `${o.xFmt(best.x)} · ${o.yFmt(best.y)}`;
    const tw = tip.textContent.length * 6.6 + 12;
    const tx = Math.min(Math.max(cx - tw / 2, L), W - R - tw);
    tip.setAttribute('x', String(tx + 6)); tipBg.setAttribute('x', String(tx)); tipBg.setAttribute('y', String(T)); tipBg.setAttribute('width', String(tw));
    cross.setAttribute('visibility', 'visible');
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') pick(e); });
  svg.addEventListener('pointerleave', () => cross.setAttribute('visibility', 'hidden'));
  wrap.append(svg, dataTable(o.title, pts.map((p) => [o.xFmt(p.x), o.yFmt(p.y)])));
  return wrap;
}

/** Vertical bars (zero baseline). One highlighted bar (the latest) is lime. @param {{label:string, value:number}[]} bars @param {{title:string, yFmt:(v:number)=>string}} o */
export function barChart(bars, o) {
  const W = 340, H = 170, L = 44, R = 8, T = 10, B = 24;
  const wrap = h('figure.chart');
  if (!bars.length || bars.every((b) => !b.value)) { wrap.append(h('p.muted', null, S.noData)); return wrap; }
  const max = niceMax(Math.max(...bars.map((b) => b.value)));
  const bw = (W - L - R) / bars.length;
  const Y = (/** @type {number} */ v) => T + (1 - v / max) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': o.title });
  for (let i = 0; i <= 2; i++) {
    const v = (max * i) / 2;
    svg.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'chart-grid' }));
    const t = s('text', { x: L - 6, y: Y(v) + 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = o.yFmt(v); svg.append(t);
  }
  bars.forEach((b, i) => {
    const x = L + i * bw + bw * 0.18, w = bw * 0.64;
    const last = i === bars.length - 1;
    const r = s('rect', { x, y: Y(b.value), width: w, height: Math.max(0, H - B - Y(b.value)), class: last ? 'chart-bar is-hi' : 'chart-bar' });
    const title = s('title'); title.textContent = `${b.label}: ${o.yFmt(b.value)}`; r.append(title);
    svg.append(r);
    if (bars.length <= 8 || i % Math.ceil(bars.length / 6) === 0 || last) {
      const t = s('text', { x: x + w / 2, y: H - 6, class: 'chart-label', 'text-anchor': 'middle' }); t.textContent = b.label; svg.append(t);
    }
  });
  wrap.append(svg, dataTable(o.title, bars.map((b) => [b.label, o.yFmt(b.value)])));
  return wrap;
}

/** Horizontal bars, top bar lime. @param {{label:string, value:number}[]} rows @param {string} title */
export function hBars(rows, title) {
  const wrap = h('figure.hbars');
  if (!rows.length) { wrap.append(h('p.muted', null, S.noData)); return wrap; }
  const max = Math.max(...rows.map((r) => r.value)) || 1;
  const ul = h('ul.hbar-list', { 'aria-label': title });
  rows.forEach((r, i) => {
    const fill = h('span.hbar-fill', { class: i === 0 ? 'is-hi' : '' });
    fill.style.setProperty('--w', String(r.value / max));
    ul.append(h('li.hbar', null, h('span.hbar-label', null, r.label), h('span.hbar-track', { 'aria-hidden': 'true' }, fill), h('span.hbar-val.mono', null, String(r.value))));
  });
  wrap.append(ul);
  return wrap;
}

/** @param {string} title @param {string[][]} rows */
function dataTable(title, rows) {
  return h('table.sr-only', null, h('caption', null, `${S.chartTable}: ${title}`),
    h('tbody', null, ...rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r[0]), h('td', null, r[1])))));
}
