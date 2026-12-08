// time.mjs: the time-travel page module (/map?view=time). Search the memory by the rarest literal you remember, see
// when it happened on a timeline, step through the days, read what arrived. Mounted by Studio's PluginScene with
// { el, host, api, options }; it draws DOM only (no WebGL) and never sets innerHTML. Server side: index.ts.
import { UNDATED, asOf, dayNum, dayTitle, groupHits, keyAction, plural, readUrl, searchPlacement, short, stepDay, writeUrl } from './tt-core.mjs';
import { CSS } from './tt-css.mjs';
import { datesOf, loadDay, loadDays, search } from './tt-data.mjs';
import { PAGE, createDayView } from './tt-dayview.mjs';
import { createReader } from './tt-reader.mjs';
import { createSearchList, hitOf } from './tt-search.mjs';
import { chordFor, rangeOf } from './tt-sound-map.mjs';
import { createSound } from './tt-sound.mjs';
import { createTimeline } from './tt-timeline.mjs';
import { ICON, clear, h, speakerIcon, state } from './tt-ui.mjs';

const PLAY_MS = 600, SOUND_KEY = 'tt-sound';
const saved = { get: () => { try { return localStorage.getItem(SOUND_KEY) === '1'; } catch { return false; } }, set: (on) => { try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch { /* private mode: not remembered */ } } };

export function mountTime(ctx) {
  const host = ctx.host ?? { fetchJson: async (p) => (await fetch(ctx.api(p))).json(), title() {}, controls: null };
  let disposed = false, days = null, list = [], tz = 0, scale = 'log', play = null, dayToken = 0, searchToken = 0;
  let day = null, dayModel = { status: 'idle', day: null }, searchModel = { status: 'idle', q: '', hits: [], total: 0 };
  const url = readUrl(location.search);
  let soundOn = saved.get(), range = { min: 1, max: 1 }, rows = new Map(), hitDays = new Map();   // sound: off until the user turns it on
  const sound = createSound();

  // ---- shell: search + scale in the title row's controls slot (or on top of the page when there is none)
  const input = h('input', { type: 'search', placeholder: 'Search the memory…', title: 'Search for the rarest word you remember, as it was written', 'aria-label': 'Search the memory', value: url.q, autocomplete: 'off', spellcheck: 'false' });
  const scaleBtns = ['log', 'linear'].map((m) => h('button', { type: 'button', 'aria-pressed': String(m === scale), onclick: () => setScale(m) }, m));
  const ctl = h('div', { class: 'tt-ctl' }, h('label', { class: 'tt-search' }, input, h('kbd', { 'aria-hidden': 'true' }, '/')));
  const timeline = createTimeline({ onPick: (d) => selectDay(d) });
  timeline.tools.append(h('div', { class: 'tt-seg', role: 'group', 'aria-label': 'Bar scale' }, ...scaleBtns));
  const reader = createReader(host, { onChange: () => { dayView.mark(reader.id); results.mark(reader.id); } });
  const dayView = createDayView({ onOpen: (d, from) => reader.open({ ...d, when: dayModel.day }, from), onPage: (off) => loadPage(off), onRetry: () => loadPage(dayModel.page?.offset ?? 0) });
  const results = createSearchList({ onOpen: (hit, from) => reader.open({ ...hit, when: hit.day }, from), onJump: (d) => selectDay(d), onRetry: () => runSearch(searchModel.q) });
  const btn = (label, title, onclick) => h('button', { class: 'tt-btn', type: 'button', title, 'aria-label': title, onclick }, label);
  const prev = btn('‹', 'Previous day with documents (←)', () => step(-1, false)), next = btn('›', 'Next day with documents (→)', () => step(1, false));
  const prevW = btn('‹‹', 'A week back (Shift+←)', () => step(-1, true)), nextW = btn('››', 'A week forward (Shift+→)', () => step(1, true));
  const playBtn = btn('▶ Play', 'Walk forward a day every 600 ms (P)', () => togglePlay());
  const soundBtn = h('button', { class: `tt-btn snd${soundOn ? ' on' : ''}`, type: 'button', title: 'Sound on/off: each day of Play is a chord', 'aria-label': 'Sound on/off', 'aria-pressed': String(soundOn), onclick: () => setSound(!soundOn) }, speakerIcon(soundOn));
  const undatedBtn = h('button', { class: 'tt-btn und', type: 'button', hidden: true, 'aria-pressed': 'false', onclick: () => selectDay(UNDATED) });
  timeline.tools.append(undatedBtn);
  const dayLabel = h('div', { class: 'tt-day', 'aria-live': 'polite' }, 'no day');
  const asofEl = h('div', { class: 'tt-asof', 'aria-live': 'polite' });
  const main = h('div', { class: 'tt-main' }, dayView.el);
  const root = h('div', { class: 'tt', 'data-view': 'time' }, h('style', {}, CSS), timeline.el,
    h('div', { class: 'tt-nav' }, prevW, prev, dayLabel, next, nextW, playBtn, soundBtn), asofEl, main, reader.el);
  ctx.el.append(root);
  // the search box: in the title row's slot; on a narrow page (under 600 px) on its own full-width row under the title row
  let where = null;
  const placeSearch = () => {
    const w = host.controls ? searchPlacement(ctx.el.clientWidth || window.innerWidth) : 'row';
    if (w === where) return;
    where = w;
    if (w === 'row') root.prepend(ctl); else host.controls.append(ctl);
  };
  placeSearch();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(placeSearch) : null;
  ro?.observe(ctx.el);
  host.title?.({ title: 'time travel', meta: 'loading…', icon: ICON });

  // ---- state -> screen
  const urlWrite = () => history.replaceState(history.state, '', `${location.pathname}${writeUrl(location.search, { q: searchModel.q, day })}${location.hash}`);
  const paintNav = () => {
    dayLabel.textContent = day ? dayTitle(day) : 'no day';
    undatedBtn.setAttribute('aria-pressed', String(day === UNDATED)); undatedBtn.classList.toggle('on', day === UNDATED);
    const has = list.length > 0, cur = onTimeline();
    prev.disabled = prevW.disabled = !has || (cur !== null && stepDay(list, cur, -1) === cur);
    next.disabled = nextW.disabled = !has || (cur !== null && stepDay(list, cur, 1) === cur);
    playBtn.disabled = !has;
  };
  const onTimeline = () => (day && day !== UNDATED ? day : null);   // the selected day when it is a day on the timeline
  function paintAsOf() {
    clear(asofEl);
    if (!days || !day) return;
    const u = days.undated;
    if (day === UNDATED) return void asofEl.append(h('b', {}, plural(u.total, 'document')), ' have no day of their own: no date in the path, and a created_at that only says when they were indexed. They are not on the timeline.');
    const a = asOf(days.days, days.projects, day);
    asofEl.append('As of the end of ', h('b', {}, day), ': ', h('b', {}, plural(a.total, 'dated document')), ' by then', a.top.length ? ' · most in ' : '',
      ...a.top.map((t) => h('span', {}, `${t.name} ${t.n.toLocaleString('en-US')}`)), u.total ? ` · plus ${u.total.toLocaleString('en-US')} undated, counted separately` : '');
  }
  function paintUndated() {
    const u = days?.undated;
    undatedBtn.hidden = !u?.total;
    if (!u?.total) return;
    const bulk = u.bulk.slice(0, 3).map((b) => b.day).join(', ');
    undatedBtn.textContent = `${u.total.toLocaleString('en-US')} undated: ${bulk ? `indexed in bulk on ${bulk}` : 'no usable date'}`;
    undatedBtn.title = 'Documents with no date in their path whose created_at only says when they were indexed. Click to list them.';
  }
  const paintDay = () => dayView.render(dayModel, reader.id);
  const paintResults = () => {
    const on = searchModel.status !== 'idle';
    main.classList.toggle('has-q', on);
    if (on) { results.render(searchModel, reader.id); if (!results.el.isConnected) main.prepend(results.el); } else results.el.remove();
  };

  function perProject() {
    const m = new Map(), row = day === UNDATED ? days?.undated : days?.days.find((d) => d.day === day);
    for (const [p, n, f] of row?.projects ?? []) { const k = short(days.projects[p]), c = m.get(k) ?? { n: 0, files: 0 }; m.set(k, { n: c.n + n, files: c.files + (f ?? 0) }); }
    return m;
  }
  async function loadPage(offset) {
    if (!day) return;
    const mine = ++dayToken, d = day;
    dayModel = { status: 'loading', day: d }; paintDay();
    try {
      const page = await loadDay(host, d, offset, PAGE);
      if (mine !== dayToken || disposed) return;
      dayModel = { status: 'ok', day: d, page: { ...page, tz: page.tz ?? tz }, perProject: perProject() };
    } catch (e) {
      if (mine !== dayToken || disposed) return;
      dayModel = { status: 'error', day: d, error: e?.message ?? String(e), page: dayModel.page };
    }
    paintDay();
  }
  function selectDay(d, { auto = false, chord = false } = {}) {
    if (!auto) stopPlay();
    day = d; timeline.select(d); paintNav(); paintAsOf(); urlWrite(); loadPage(0);
    if (chord) playDay(d);   // a step of Play or an arrow key, not a click on the timeline
  }
  function step(dir, week) { const n = stepDay(list, onTimeline(), dir, week); if (n && n !== day) selectDay(n, { chord: true }); }

  // ---- sound: a day is a chord (tt-sound-map.mjs); off by default, remembered in localStorage, started by a click or a key
  const playDay = (d) => { if (soundOn) sound.play(chordFor(d, rows.get(d), range, hitDays.has(d))); };
  function setSound(on) {
    soundOn = on; saved.set(on);
    soundBtn.setAttribute('aria-pressed', String(on)); soundBtn.classList.toggle('on', on);
    soundBtn.replaceChildren(speakerIcon(on));
    if (on) { sound.enable(); playDay(day); } else sound.stop();
  }
  const onVisible = () => sound.hidden(document.hidden);
  document.addEventListener('visibilitychange', onVisible);

  function stopPlay() { if (play) { clearInterval(play); play = null; } sound.stop(); playBtn.textContent = '▶ Play'; playBtn.classList.remove('on'); }
  function togglePlay() {
    if (play) return stopPlay();
    if (!list.length) return;
    if (!onTimeline() || stepDay(list, day, 1) === day) selectDay(list[0], { auto: true, chord: true });   // at the end (or nowhere): start again
    playBtn.textContent = '❚❚ Pause'; playBtn.classList.add('on');
    play = setInterval(() => { const n = stepDay(list, day, 1); if (!n || n === day) stopPlay(); else selectDay(n, { auto: true, chord: true }); }, PLAY_MS);
  }
  function setScale(m) { scale = m; scaleBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === m))); timeline.setScale(m); }

  // ---- search: hits as a list and as ticks at their dates
  async function runSearch(q) {
    const mine = ++searchToken;
    searchModel = { status: q ? 'loading' : 'idle', q, hits: [], total: 0 };
    hitDays = new Map(); timeline.setTicks(hitDays); urlWrite(); paintResults();
    if (!q) return;
    try {
      const r = await search(host, q);
      if (mine !== searchToken || disposed) return;
      const raw = r.results.map(hitOf);
      searchModel = { status: 'ok', q, hits: groupHits(raw), chunks: raw.length, total: r.total };   // one row per file
      paintResults();
      const when = await datesOf(host, searchModel.hits.map((x) => x.id)).catch(() => ({}));
      if (mine !== searchToken || disposed) return;
      const ticks = new Map();
      for (const x of searchModel.hits) { x.day = when[x.id] ?? null; if (dayNum(x.day) !== null) ticks.set(x.day, (ticks.get(x.day) ?? 0) + 1); }
      hitDays = ticks; timeline.setTicks(ticks); paintResults();
    } catch (e) {
      if (mine !== searchToken || disposed) return;
      searchModel = { status: 'error', q, hits: [], total: 0, error: e?.message ?? String(e) }; paintResults();
    }
  }

  // ---- keyboard: / search, ← → a day, Shift a week, P play, Esc closes the reader
  const onKey = (e) => {
    const typing = !!e.target?.closest?.('input,textarea,select,[contenteditable]');
    const act = keyAction(e, typing);
    if (!act) return;
    if (act === 'escape') { if (reader.close()) e.preventDefault(); else if (typing) input.blur(); return; }
    e.preventDefault();
    if (act === 'focus-search') { input.focus(); input.select(); } else if (act === 'play') togglePlay();
    else if (act.startsWith('chunk')) reader.step(act.endsWith('forward') ? 1 : -1);
    else step(act.endsWith('forward') ? 1 : -1, act.startsWith('week'));
  };
  window.addEventListener('keydown', onKey);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(input.value.trim()); } });

  // ---- load the days, then open on the URL's day (else the latest) and its search
  async function boot() {
    clear(dayView.body).append(state('loading', 'Reading the days…', 'The first call counts every document; it takes a second or two.'));
    try {
      days = await loadDays(host);
      if (disposed) return;
      tz = days.tz ?? 0; list = days.days.map((d) => d.day); range = rangeOf(days.days); rows = new Map(days.days.map((d) => [d.day, d]));
      host.title?.({ title: 'time travel', meta: days.total ? `${days.total.toLocaleString('en-US')} documents · ${plural(list.length, 'day')} · ${days.first} to ${days.last}${days.undated.total ? ` · ${days.undated.total.toLocaleString('en-US')} undated` : ''}` : 'empty', icon: ICON });
      if (!list.length) { dayModel = { status: 'idle', day: null }; clear(dayView.body).append(state('empty', 'No documents yet', 'Teach this Oracle something and it will appear here, on its day.')); paintNav(); return; }
      timeline.setData(days); paintUndated();
      if (url.q) runSearch(url.q);
      selectDay(url.day ?? list.at(-1), { auto: true });
    } catch (e) {
      if (disposed) return;
      host.title?.({ title: 'time travel', meta: 'could not load', icon: ICON });
      clear(dayView.body).append(state('error', 'Could not read the days', e?.message ?? String(e), () => boot()));
    }
  }
  paintNav(); boot();

  return {
    dispose() {
      disposed = true; stopPlay(); sound.dispose(); document.removeEventListener('visibilitychange', onVisible); timeline.destroy(); ro?.disconnect(); window.removeEventListener('keydown', onKey);
      reader.close(); ctl.remove(); root.remove();
    },
  };
}

export default { name: 'time-travel', mount: (ctx) => mountTime(ctx) };
