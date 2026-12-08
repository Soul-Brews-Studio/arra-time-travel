// tt-timeline.mjs: one bar per calendar day across the whole span, stacked by type, log or linear; month labels
// underneath; red ticks for search hits; a click selects a day. SVG in a viewBox of one unit per day, so it fits any
// width: 188 days in 1200 px or 360 days in 800 px stay readable (bars are drawn 0.8 of a day wide).
import { TYPES, dayAt, dayNum, fit, monthTicks, placeLabels, plural, stack, weekday } from './tt-core.mjs';
import { clear, h, svg } from './tt-ui.mjs';

const BAR_H = 100, TICK_Y = 105, VIEW_H = 124;

export function createTimeline({ onPick }) {
  let data = null, mode = 'log', selected = null, ticks = new Map(), hover = null;
  const root = svg('svg', { class: 'tl', viewBox: '0 0 1 124', preserveAspectRatio: 'none', role: 'button', tabindex: '0', 'aria-label': 'Timeline of documents per day: click a day, or use the arrow keys' });
  const bars = svg('g'), marks = svg('g'), over = svg('g');
  root.append(bars, marks, over);
  const months = h('div', { class: 'tt-months', 'aria-hidden': 'true' });
  const tip = h('div', { class: 'tt-tip', hidden: true });
  const legend = h('div', { class: 'tt-legend', 'aria-hidden': 'true' }, ...[...TYPES, 'other'].map((t) => h('span', {}, h('i', { style: `background:var(--c-${t})` }), t)));
  const tools = h('div', { class: 'tt-tools' }, legend);   // the page puts the log / linear switch here
  const inner = h('div', { class: 'tt-inner' }, root, months, tip), scroller = h('div', { class: 'tt-scroll' }, inner);
  const el = h('section', { class: 'tt-tl' }, scroller, tools);
  const byDay = new Map();
  const span = () => (data ? dayNum(data.last) - dayNum(data.first) + 1 : 1);
  const rect = (cls, i, y, hgt, w = 0.8, off = 0.1) => svg('rect', { class: cls, x: i + off, y, width: w, height: Math.max(hgt, 0) });

  function draw() {
    clear(bars); clear(marks); clear(over); clear(months);
    if (!data) return;
    const n = span(), a = dayNum(data.first), max = Math.max(...data.days.map((d) => d.total), 1);
    root.setAttribute('viewBox', `0 0 ${n} ${VIEW_H}`);
    layout();
    bars.append(svg('line', { class: 'base', x1: 0, x2: n, y1: BAR_H + 0.5, y2: BAR_H + 0.5 }));
    for (const d of data.days) {
      const i = dayNum(d.day) - a;
      for (const s of stack(d, max, mode)) bars.append(rect(`bar t-${TYPES.includes(s.type) ? s.type : 'other'}`, i, BAR_H - (s.y + s.h) * BAR_H, Math.max(s.h * BAR_H, 0.8)));
    }
    for (const [day, k] of ticks) {
      const i = dayNum(day) - a;
      if (i >= 0 && i < n) marks.append(rect('hit', i, TICK_Y, 5 + Math.min(14, k * 2), 0.9, 0.05));
    }
    for (const t of monthTicks(data.first, data.last)) months.append(h('span', { 'data-x': t.x }, t.label));
    placeMonths();
    paintOver();
  }
  // the box is as wide as the page; under 2 px a day it keeps that width and scrolls inside itself (dark scrollbar)
  function layout() {
    if (!data) return;
    const f = fit(span(), scroller.clientWidth);
    inner.style.width = f.scrolls ? `${f.width}px` : '100%';
    placeMonths();
  }
  // every month label stays fully inside the box: the first and last are moved in from the edges, one that would touch its
  // neighbour is hidden (the rounded corner of the box clipped "Jul 2025" to "ul 2025")
  function placeMonths() {
    const spans = [...months.children];
    if (!spans.length) return;
    const placed = placeLabels(spans.map((s) => ({ x: Number(s.dataset.x) })), inner.clientWidth, spans.map((s) => s.offsetWidth));
    spans.forEach((s, i) => { s.style.left = `${placed[i].left}px`; s.hidden = placed[i].hidden; });
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  ro?.observe(scroller);
  function reveal() {   // keep the selected day inside the scrolled box
    if (!data || !selected || !(inner.clientWidth > scroller.clientWidth)) return;
    const x = ((dayNum(selected) - dayNum(data.first) + 0.5) / span()) * inner.clientWidth;
    if (x < scroller.scrollLeft + 24 || x > scroller.scrollLeft + scroller.clientWidth - 24) scroller.scrollLeft = x - scroller.clientWidth / 2;
  }
  function paintOver() {
    clear(over);
    if (!data) return;
    const a = dayNum(data.first);
    if (hover && hover !== selected) over.append(rect('hov', dayNum(hover) - a, 0, VIEW_H, 1, 0));
    if (selected && dayNum(selected) >= a && dayNum(selected) <= dayNum(data.last)) over.append(rect('sel', dayNum(selected) - a, 0, VIEW_H, 1, 0));
  }
  function tipFor(day, x) {
    const d = byDay.get(day), k = ticks.get(day);
    clear(tip).append(h('b', {}, `${weekday(day)} ${day}`), d ? `${plural(d.total, 'document')}` : 'no documents',
      d ? h('div', {}, h('i', {}, Object.entries(d.types).map(([t, c]) => `${t} ${c.toLocaleString('en-US')}`).join(' · '))) : null,
      k ? h('div', {}, `${plural(k, 'search hit')}`) : null);
    tip.hidden = false;
    const w = inner.clientWidth, tw = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(w - tw, x - tw / 2))}px`;
  }
  const dayFrom = (e) => { const r = root.getBoundingClientRect(); return { f: (e.clientX - r.left) / Math.max(r.width, 1), x: e.clientX - r.left }; };
  root.addEventListener('pointermove', (e) => {
    if (!data) return;
    const { f, x } = dayFrom(e);
    hover = dayAt(data.first, data.last, f); paintOver(); tipFor(hover, x);
  });
  root.addEventListener('pointerleave', () => { hover = null; tip.hidden = true; paintOver(); });
  root.addEventListener('click', (e) => { if (data) onPick(dayAt(data.first, data.last, dayFrom(e).f)); });

  // keyboard on the focused timeline: Enter or Space picks the day it shows; the arrows are the page's (time.mjs)
  root.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && data) { e.preventDefault(); onPick(selected ?? data.last); } });

  return {
    el, tools,
    destroy() { ro?.disconnect(); },
    setData(d) { data = d; byDay.clear(); for (const r of d?.days ?? []) byDay.set(r.day, r); draw(); },
    setScale(m) { mode = m; draw(); },
    setTicks(map) { ticks = map; draw(); },
    select(day) { selected = dayNum(day) === null ? null : day; paintOver(); reveal(); },
  };
}
