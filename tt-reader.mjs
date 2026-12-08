// tt-reader.mjs: the side panel that reads one document (GET /api/doc/:id). The text goes in as a text node inside a
// pre-wrap element: line breaks stay, markup in a document stays text. A row that stands for several chunks of a file opens
// the first and steps through the rest with ‹ › (or [ and ]). Esc closes it (time.mjs routes the keys) and focus returns
// to the row that opened it.
import { loadDoc } from './tt-data.mjs';
import { short, stepIndex } from './tt-core.mjs';
import { chip, clear, h, state } from './tt-ui.mjs';

export const MAX_CHARS = 200_000;

export function createReader(host, { onChange = () => {} } = {}) {
  let token = 0, opener = null, group = null, meta = null, ids = [], at = 0;
  const close = h('button', { class: 'x', type: 'button', 'aria-label': 'Close the document', onclick: () => api.close() }, '×');
  const head = h('header', {});
  const text = h('div', { class: 'scroll' });
  const el = h('aside', { class: 'tt-reader', hidden: true, role: 'dialog', 'aria-label': 'Document', tabindex: '-1' }, head, text);
  head.append(close);

  function paintHead(m) {
    const many = ids.length > 1;
    const nav = many ? h('div', { class: 'chunks' },
      h('button', { class: 'tt-btn', type: 'button', 'aria-label': 'Previous chunk ([)', title: 'Previous chunk ([)', disabled: at <= 0, onclick: () => api.step(-1) }, '‹'),
      h('span', { 'aria-live': 'polite' }, `chunk ${at + 1} of ${m.chunks ?? ids.length}`),
      h('button', { class: 'tt-btn', type: 'button', 'aria-label': 'Next chunk (])', title: 'Next chunk (])', disabled: at >= ids.length - 1, onclick: () => api.step(1) }, '›')) : null;
    clear(head).append(close, h('h2', {}, m.title ?? m.source_file ?? m.id),
      h('div', { class: 'meta' }, chip(m.type), ...[short(m.project), m.when, m.source_file].filter(Boolean).map((t) => h('span', {}, t))), nav);
  }
  async function show(i) {
    const mine = ++token; at = i;
    paintHead(meta); clear(text).append(state('loading', 'Loading the document…'));
    try {
      const doc = await loadDoc(host, ids[i]);
      if (mine !== token) return;
      const body = String(doc?.content ?? '');
      paintHead({ ...meta, type: doc?.type ?? meta.type, project: doc?.project ?? meta.project, source_file: doc?.source_file ?? meta.source_file });
      clear(text).append(h('pre', {}, body.length > MAX_CHARS ? `${body.slice(0, MAX_CHARS)}\n\n… cut at ${MAX_CHARS.toLocaleString('en-US')} of ${body.length.toLocaleString('en-US')} characters` : body || '(empty document)'));
      text.scrollTop = 0;
    } catch (e) {
      if (mine !== token) return;
      clear(text).append(state('error', 'Could not load this document', e?.message ?? String(e), () => show(i)));
    }
  }
  const api = {
    el,
    get isOpen() { return !el.hidden; },
    get id() { return group; },   // the row it was opened from (a file's first chunk), whichever chunk is showing
    get hasChunks() { return ids.length > 1; },
    open(m, from) {
      meta = m; group = m.id; ids = m.ids?.length ? m.ids : [m.id]; opener = from ?? opener;
      el.hidden = false; el.focus(); onChange();
      return show(0);
    },
    step(dir) { const i = stepIndex(at, ids.length, dir); return i === at ? undefined : show(i); },
    close() {
      if (el.hidden) return false;
      token++; el.hidden = true; group = null;
      if (opener?.isConnected) opener.focus();
      opener = null; onChange();
      return true;
    },
  };
  return api;
}
