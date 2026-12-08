// tt-reader.mjs: the side panel that reads one document (GET /api/doc/:id). The text goes in as a text node inside a
// pre-wrap element: line breaks stay, markup in a document stays text. Esc closes it (time.mjs routes the key) and focus
// returns to the row that opened it.
import { loadDoc } from './tt-data.mjs';
import { short } from './tt-core.mjs';
import { chip, clear, h, state } from './tt-ui.mjs';

export const MAX_CHARS = 200_000;

export function createReader(host, { onChange = () => {} } = {}) {
  let token = 0, opener = null, current = null;
  const close = h('button', { class: 'x', type: 'button', 'aria-label': 'Close the document', onclick: () => api.close() }, '×');
  const head = h('header', {});
  const text = h('div', { class: 'scroll' });
  const el = h('aside', { class: 'tt-reader', hidden: true, role: 'dialog', 'aria-label': 'Document', tabindex: '-1' }, head, text);
  head.append(close);

  function paintHead(meta) {
    clear(head).append(close, h('h2', {}, meta.title ?? meta.source_file ?? meta.id),
      h('div', { class: 'meta' }, chip(meta.type), ...[short(meta.project), meta.when, meta.source_file].filter(Boolean).map((t) => h('span', {}, t))));
  }
  const api = {
    el,
    get isOpen() { return !el.hidden; },
    get id() { return current; },
    async open(meta, from) {
      const mine = ++token; opener = from ?? opener; current = meta.id;
      el.hidden = false; paintHead(meta); clear(text).append(state('loading', 'Loading the document…'));
      el.focus(); onChange();
      try {
        const doc = await loadDoc(host, meta.id);
        if (mine !== token) return;
        const body = String(doc?.content ?? '');
        const cut = body.length > MAX_CHARS;
        paintHead({ ...meta, type: doc?.type ?? meta.type, project: doc?.project ?? meta.project, source_file: doc?.source_file ?? meta.source_file });
        clear(text).append(h('pre', {}, cut ? `${body.slice(0, MAX_CHARS)}\n\n… cut at ${MAX_CHARS.toLocaleString('en-US')} of ${body.length.toLocaleString('en-US')} characters` : body || '(empty document)'));
      } catch (e) {
        if (mine !== token) return;
        clear(text).append(state('error', 'Could not load this document', e?.message ?? String(e), () => api.open(meta, opener)));
      }
    },
    close() {
      if (el.hidden) return false;
      token++; el.hidden = true; current = null;
      if (opener?.isConnected) opener.focus();
      opener = null; onChange();
      return true;
    },
  };
  return api;
}
