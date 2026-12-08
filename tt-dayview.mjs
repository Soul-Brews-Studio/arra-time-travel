// tt-dayview.mjs: the selected day's files (one row per source_file, ×N for its chunks), grouped by project (short name), 50 to a page. Paints one state at a
// time: loading, error (retry), empty, or the list. Rows are buttons: Tab and Enter work, a click opens the reader.
import { clock, dayTitle, filesText, plural, short } from './tt-core.mjs';
import { chip, chunksBadge, clear, h, state } from './tt-ui.mjs';

export const PAGE = 50;

/** model: { status: 'idle'|'loading'|'error'|'ok', day, page?, error?, perProject?: Map<short, { n, files }> } */
export function createDayView({ onOpen, onPage, onRetry }) {
  const title = h('span', {}), count = h('span', {});
  const head = h('h3', {}, title, count);
  const body = h('div', { 'aria-live': 'polite' });
  const el = h('section', { class: 'tt-col', 'aria-label': 'Documents of the selected day' }, head, body);

  function pager(p) {
    const from = p.files ? p.offset + 1 : 0, to = p.offset + p.docs.length;
    return h('div', { class: 'tt-pager' },
      h('button', { class: 'tt-btn', type: 'button', disabled: p.offset <= 0, onclick: () => onPage(Math.max(0, p.offset - PAGE)) }, '‹ Prev'),
      h('span', {}, `${from.toLocaleString('en-US')}–${to.toLocaleString('en-US')} of ${plural(p.files, 'file')}`),
      h('button', { class: 'tt-btn', type: 'button', disabled: to >= p.files, onclick: () => onPage(p.offset + PAGE) }, 'Next ›'));
  }

  function render(m, openId) {
    title.textContent = m.day ? dayTitle(m.day) : 'Day';
    count.textContent = m.status === 'ok' ? filesText(m.page.total, m.page.files) : '';
    // loading over a list already on screen (stepping, Play): keep it, dimmed, so the rows do not blink out and back
    if (m.status === 'loading' && body.firstChild && !body.querySelector('.sk-wrap,.tt-state')) { body.classList.add('stale'); return; }
    body.classList.remove('stale');
    clear(body);
    if (m.status === 'idle') return body.append(state('empty', 'Pick a day', 'Click a bar on the timeline, press ← or →, or search and choose a hit.'));
    if (m.status === 'loading') return body.append(state('loading', 'Loading the day…'));
    if (m.status === 'error') return body.append(state('error', 'Could not load this day', m.error, onRetry));
    const p = m.page;
    if (!p.total) return body.append(state('empty', 'Nothing arrived this day', 'No document is dated to this day.'));
    if (!p.docs.length) return body.append(state('empty', 'No more documents', 'This page is past the end of the day.'), pager(p));
    if (p.day === 'undated') body.append(h('div', { class: 'tt-note' }, 'Undated: no date in the path, and indexed in bulk. Listed in time order, 50 files to a page.'));
    const groups = new Map();
    for (const d of p.docs) { const k = short(d.project); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
    for (const [name, docs] of groups) {
      const c = m.perProject?.get(name) ?? { n: docs.reduce((a, d) => a + d.chunks, 0), files: docs.length };
      body.append(h('div', { class: 'tt-grp' }, name, h('small', {}, filesText(c.n, c.files))));
      for (const d of docs) {
        body.append(h('button', { class: 'row', type: 'button', title: d.source_file, 'aria-current': d.id === openId ? 'true' : null, 'data-id': d.id, onclick: (e) => onOpen(d, e.currentTarget) },
          chip(d.type), h('span', { class: 'ttl' }, d.title), chunksBadge(d.chunks), h('span', { class: 'tm' }, d.by === 'path' ? '' : clock(d.created_at, p.tz ?? 0))));
      }
    }
    body.append(pager(p));
    el.scrollTop = 0;
  }
  /** Mark the row of the open document without redrawing the list (a redraw would reset its scroll). */
  const mark = (id) => { for (const b of body.querySelectorAll('[data-id]')) b.setAttribute('aria-current', String(b.dataset.id === id)); };
  return { el, body, render, mark };
}
