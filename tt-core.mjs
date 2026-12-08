// tt-core.mjs: the pure helpers of the page (dates, steps, URL, bar geometry, "as of"). No DOM, no network: tests/ runs them.
export const DAY_MS = 86_400_000;
export const TYPES = ['learning', 'retro', 'principle', 'pattern'];
export const UNDATED = 'undated';   // the day name of documents with no date of their own (bulk-indexed)
export const short = (p) => String(p || 'unknown').split('/').filter(Boolean).pop() || 'unknown';

// ---- dates: a day is the string YYYY-MM-DD, a day number counts days since 1970-01-01 (no time zones, no DST)
export function dayNum(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const n = ms / DAY_MS;
  return new Date(ms).toISOString().slice(0, 10) === s ? n : null;
}
export const dayStr = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (s, k) => { const n = dayNum(s); return n === null ? null : dayStr(n + k); };
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
/** The heading of a day: 'Thu 2026-08-20', or 'Undated'. */
export const dayTitle = (s) => (s === UNDATED ? 'Undated' : `${weekday(s)} ${s}`);
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekday = (s) => WEEKDAYS[(((dayNum(s) + 4) % 7) + 7) % 7];   // 1970-01-01 was a Thursday
/** HH:MM of an epoch-ms instant in a zone `offsetMin` minutes east of UTC. */
export function clock(ms, offsetMin = 0) {
  const m = Math.floor(ms / 60000) + offsetMin, mm = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
}
/** The local day (YYYY-MM-DD) of an epoch-ms instant, in the same zone. */
export const dayOfMs = (ms, offsetMin = 0) => dayStr(Math.floor((ms + offsetMin * 60000) / DAY_MS));

// ---- stepping: `list` is the sorted days that have documents
/** The day one step from `cur` (+1 / -1), or a week (Shift) of calendar days: the first day with documents at or after
 *  cur+7 (or the last at or before cur-7). Stays put at the ends; with no current day, +1 goes to the first, -1 to the last. */
export function stepDay(list, cur, dir, week = false) {
  if (!list.length) return null;
  const at = cur ? list.indexOf(cur) : -1;
  if (!cur) return dir > 0 ? list[0] : list.at(-1);
  if (week) {
    const want = addDays(cur, dir * 7);
    if (dir > 0) return list.find((d) => d >= want) ?? list.at(-1);
    for (let i = list.length - 1; i >= 0; i--) if (list[i] <= want) return list[i];
    return list[0];
  }
  if (at >= 0) return list[Math.min(list.length - 1, Math.max(0, at + dir))];
  if (dir > 0) return list.find((d) => d > cur) ?? list.at(-1);
  for (let i = list.length - 1; i >= 0; i--) if (list[i] < cur) return list[i];
  return list[0];
}

// ---- "as of": what existed by the end of a day
/** { total, top: [{ name, n }] x5 } over every day <= `day`; projects are named by their short name and summed. */
export function asOf(days, projects, day, topN = 5) {
  let total = 0;
  const by = new Map();
  for (const d of days) {
    if (d.day > day) break;
    total += d.total;
    for (const [p, n] of d.projects ?? []) { const name = short(projects[p]); by.set(name, (by.get(name) ?? 0) + n); }
  }
  const top = [...by].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)).slice(0, topN);
  return { total, top };
}

// ---- URL: ?view=time&q=...&day=... (other params, such as host, are kept)
export function readUrl(search) {
  const p = new URLSearchParams(search);
  const day = p.get('day');
  return { q: (p.get('q') ?? '').trim(), day: dayNum(day) === null && day !== UNDATED ? null : day };
}
export function writeUrl(search, { q, day }) {
  const p = new URLSearchParams(search);
  for (const [k, v] of [['q', q], ['day', day]]) { if (v) p.set(k, v); else p.delete(k); }
  const s = p.toString();
  return s ? `?${s}` : '';
}

// ---- timeline geometry
/** Height 0..1 of a bar of `n` documents under the tallest `max`, linear or log. */
export function barHeight(n, max, mode) {
  if (!n || !max) return 0;
  return mode === 'linear' ? n / max : Math.log1p(n) / Math.log1p(max);
}
/** Stacked segments of one day, bottom to top in TYPES order (unknown types last): [{ type, y, h }], y and h in 0..1. */
export function stack(day, max, mode) {
  const total = barHeight(day.total, max, mode);
  const keys = [...TYPES, ...Object.keys(day.types).filter((t) => !TYPES.includes(t)).sort()];
  const out = [];
  let y = 0;
  for (const type of keys) {
    const n = day.types[type] ?? 0;
    if (!n) continue;
    const h = total * (n / day.total);
    out.push({ type, y, h });
    y += h;
  }
  return out;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Month labels for the span first..last: [{ x, label, day }], x = 0..1 along the span, one per month start (and the first
 *  day, unless the next month starts within 12 days); the first label and every January carry the year. */
export function monthTicks(first, last) {
  const a = dayNum(first), b = dayNum(last);
  if (a === null || b === null || b < a) return [];
  const span = b - a + 1, out = [];
  for (let n = a; n <= b; n++) {
    const s = dayStr(n);
    if (!s.endsWith('-01') && n !== a) continue;
    // a first label that would sit on top of the next month's (the span starts late in a month) gives way to it
    let nx = n; while (!dayStr(nx).endsWith('-01')) nx++;   // the next month start
    if (n === a && !s.endsWith('-01') && nx - n < 12 && nx <= b) continue;
    const mon = MONTHS[+s.slice(5, 7) - 1];
    out.push({ x: (n - a) / span, label: !out.length || s.slice(5, 7) === '01' ? `${mon} ${s.slice(0, 4)}` : mon, day: s });
  }
  return out;
}
/** The day under a pointer at fraction `f` (0..1) across a span of first..last. */
export function dayAt(first, last, f) {
  const a = dayNum(first), b = dayNum(last);
  const i = Math.min(b - a, Math.max(0, Math.floor(f * (b - a + 1))));
  return dayStr(a + i);
}

// ---- keys: what a key press means on this page. `typing` = focus is in a text field
export function keyAction(e, typing) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Escape') return 'escape';
  if (typing) return null;
  if (e.key === '/') return 'focus-search';
  if (e.key === 'ArrowLeft') return e.shiftKey ? 'week-back' : 'day-back';
  if (e.key === 'ArrowRight') return e.shiftKey ? 'week-forward' : 'day-forward';
  if (e.key === 'p' || e.key === 'P') return 'play';
  if (e.key === '[') return 'chunk-back';
  if (e.key === ']') return 'chunk-forward';
  return null;
}

// ---- fit: the timeline gets the page's width; below `minPerDay` px per day it keeps that and scrolls inside its own box
/** { width, perDay, scrolls } for `span` days in a box `container` px wide. */
export function fit(span, container, minPerDay = 2) {
  const n = Math.max(1, span), box = Math.max(0, container);
  const width = Math.max(box, n * minPerDay);
  return { width, perDay: width / n, scrolls: width > box };
}
// ---- files: each chunk of a file is its own document; the lists show one row per file
/** One entry per source_file (in the order the files first appear): the first hit, plus `ids` of all its hits and `chunks`. */
export function groupHits(hits) {
  const by = new Map(), out = [];
  for (const x of hits) {
    const k = x.source_file || x.id, g = by.get(k);
    if (g) { g.ids.push(x.id); g.chunks++; } else { const e = { ...x, ids: [x.id], chunks: 1 }; by.set(k, e); out.push(e); }
  }
  return out;
}
/** '396 documents in 141 files'. */
export const filesText = (docs, files) => `${plural(docs, 'document')} in ${plural(files, 'file')}`;
/** The chunk after a step of `dir` in a list of `n`, clamped to the ends. */
export const stepIndex = (i, n, dir) => Math.min(Math.max(0, n - 1), Math.max(0, i + dir));

// ---- axis labels: every label stays fully inside the box
/** Left offsets (px) for labels at fractions `x` of a `box`-px axis, `widths` px wide: a label is moved in from either edge by `pad`;
 *  one that would touch the previous visible label (`gap` px) or does not fit at all is `hidden`. [{ left, hidden }] */
export function placeLabels(labels, box, widths, pad = 8, gap = 8) {
  let edge = -Infinity;
  return labels.map((l, i) => {
    const w = widths[i] ?? 0, fits = w + 2 * pad <= box;
    const left = Math.max(pad, Math.min(l.x * box, box - w - pad));
    const hidden = !fits || left < edge + gap;
    if (!hidden) edge = left + w;
    return { left, hidden };
  });
}
/** Where the search box lives: a narrow page (under 600 px) gives it its own row under the title row; a wide one, the title row's slot. */
export const searchPlacement = (width, threshold = 600) => (width < threshold ? 'row' : 'slot');
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
