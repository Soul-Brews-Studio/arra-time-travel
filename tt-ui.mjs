// tt-ui.mjs: DOM helpers. Nothing here ever sets innerHTML: every string from a document goes in as a text node.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export function svg(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

/** The type chip: a colour square and the type's name (the colour never carries the meaning alone). */
export const chip = (type) => h('span', { class: `chip ${String(type).replace(/[^a-z]/g, '')}` }, h('i'), String(type || 'unknown'));

/** A panel state: loading, empty or error (with the retry button when `retry` is given). */
export function state(kind, title, detail, retry) {
  // loading keeps the panel's rows in place as a skeleton, so nothing jumps when the data arrives
  if (kind === 'loading') return h('div', { class: 'sk-wrap', role: 'status' }, h('div', { class: 'sk', 'aria-hidden': 'true' }, ...Array.from({ length: 8 }, () => h('i'))), h('div', { class: 'tt-note' }, title, detail ? ` ${detail}` : ''));
  return h('div', { class: `tt-state ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, h('b', {}, title), detail ? h('span', {}, detail) : null,
    retry ? h('button', { class: 'tt-btn', type: 'button', onclick: retry }, 'Try again') : null);
}
/** The "×3" on a row that stands for several chunks of one file. */
export const chunksBadge = (n) => (n > 1 ? h('span', { class: 'xn', title: `${n} chunks of this file` }, `×${n}`) : null);
export const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 4v4h4"/></svg>';
