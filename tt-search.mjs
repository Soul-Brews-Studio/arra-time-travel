// tt-search.mjs: the list of search hits, one row per file (×N when several chunks matched): type chip, project, title, date. The row opens the reader; the date button
// jumps the timeline to that day. Its states: loading, error (retry), empty, results.
import { plural, short } from './tt-core.mjs';
import { titleOf } from './tt-title.mjs';
import { chip, chunksBadge, clear, h, state } from './tt-ui.mjs';

/** The shape the list and the ticks both use: a search result plus its title; `day` is set once the date is known
 *  (a day string, or null when the server has no date for it). */
export const hitOf = (r) => ({ id: r.id, type: r.type, project: r.project, source_file: r.source_file, title: titleOf(r.content, r.source_file) });

/** model: { status: 'idle'|'loading'|'error'|'ok', q, hits (one per file), chunks (raw hits), total, error } */
export function createSearchList({ onOpen, onJump, onRetry }) {
  const title = h('span', {}), count = h('span', {});
  const body = h('div', { 'aria-live': 'polite' });
  const el = h('section', { class: 'tt-col', 'aria-label': 'Search results' }, h('h3', {}, title, count), body);

  function render(m, openId) {
    clear(body);
    title.textContent = m.q ? `Search: ${m.q}` : 'Search';
    count.textContent = m.status === 'ok' ? `${plural(m.chunks ?? m.hits.length, 'hit')} in ${plural(m.hits.length, 'file')}${m.total > (m.chunks ?? 0) ? ` · ${m.total.toLocaleString('en-US')} match` : ''}` : '';
    if (m.status === 'loading') return body.append(state('loading', 'Searching…'));
    if (m.status === 'error') return body.append(state('error', 'Search failed', m.error, onRetry));
    if (m.status === 'ok' && !m.hits.length) return body.append(state('empty', `Nothing matches “${m.q}”`, 'Try the rarest word you remember, as it was written.'));
    for (const hit of m.hits) {
      body.append(h('div', { class: 'hit-r' },
        h('button', { class: 'row', type: 'button', title: hit.source_file, 'data-id': hit.id, 'aria-current': hit.id === openId ? 'true' : null, onclick: (e) => onOpen(hit, e.currentTarget) },
          chip(hit.type), h('span', { class: 'proj' }, short(hit.project)), h('span', { class: 'ttl' }, hit.title), chunksBadge(hit.chunks)),
        hit.day ? h('button', { class: 'go', type: 'button', title: 'Show this day', onclick: () => onJump(hit.day) }, hit.day)
          : h('span', { class: 'go off' }, hit.day === undefined ? '…' : 'no date')));
    }
  }
  const mark = (id) => { for (const b of body.querySelectorAll('[data-id]')) b.setAttribute('aria-current', String(b.dataset.id === id)); };
  return { el, render, mark };
}
