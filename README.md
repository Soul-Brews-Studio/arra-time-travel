# time-travel

Memory > **Time** for arra Studio: search the memory by the rarest literal you remember, see when it happened on a day-by-day timeline, step through the days and read what arrived. It replaces the Map globe, which drew 50,000 dots and answered nothing.

## Install

```
maw plugin install Soul-Brews-Studio/arra-time-travel
arra plugin install Soul-Brews-Studio/arra-time-travel
```

Update: `maw plugin update time-travel`

No restart: the **Time** tab appears under Memory (`/map?view=time`). The server side needs Bun (it opens the arra database with `bun:sqlite`).

## Use

- type the rarest word you remember and press Enter (`/` focuses the box): the hits are a list (type, project, title, date) and red ticks on the timeline at their dates; the query is in the URL as `&q=`
- the timeline has one bar per day, stacked by type (learning, retro, principle, pattern); **log** keeps a one-document day visible beside a 500,000-document day, **linear** is to scale; hover for the counts, click to pick a day
- the day view lists that day's documents grouped by project (50 to a page); the day is in the URL as `&day=YYYY-MM-DD`, so a day is a link
- ← → one day with documents, Shift+← → a week, **Play** (or `p`) walks forward a day every 600 ms and stops at the end
- the "as of" line says how many documents existed by the end of the selected day and which 5 projects had the most by then
- click a row or a hit to read the document in the side panel (plain text, line breaks kept); Esc closes it and puts the focus back
- everything works with the keyboard alone; every panel has a loading, empty and error state

## Config

| setting | default | |
|---|---|---|
| `config.tzOffsetMinutes` in `plugin.json`, or env `TIME_TRAVEL_TZ_OFFSET_MINUTES` | `0` | minutes east of UTC that a "day" is counted in; `420` gives Bangkok days |
| env `ORACLE_DB_PATH` | | the database file; else `$ORACLE_DATA_DIR/oracle.db`, else `~/.arra-oracle-v2/oracle.db` |
| header `x-oracle-tenant` | `default` | which tenant's documents are counted |

Days are UTC by default because that is how the live database's 187 days (2025-08-26 to 2026-08-20) count; with `420` the same data is 188 days, the last one 2026-08-21. The loader hands a route handler the manifest's own `config` only, not the values saved on the Plugins page, so there is no `configSchema` to edit: change `plugin.json` or the env.

## How it works

Three read-only routes, mounted by the loader at exactly the `path` written in `plugin.json`:

| route | answers |
|---|---|
| `GET /api/plugins/time-travel/days` | one row per day: `day`, `total`, per `types`, per project (indexes into `projects`); cached 5 minutes |
| `GET /api/plugins/time-travel/day?day=YYYY-MM-DD&limit=&offset=` | that day's documents: `id type project source_file title created_at`; limit 50 (max 200) |
| `GET /api/plugins/time-travel/when?ids=a,b,c` | `created_at` of up to 100 documents: the dates of a search's hits (`/api/search` has none) |

The handler opens the database itself, **read-only** (`new Database(path, { readonly: true })`, `busy_timeout = 5000`, once), and filters `tenant_id = 'default'`. It uses the index `idx_documents_tenant_created (tenant_id, created_at)`: the rollup walks it in 14-day windows and yields the event loop between windows, so a 500,000-row GROUP BY never holds the server's single thread for its whole run, and a computation that outlives the loader's 5 s handler timeout still fills the cache for the retry. The day list never reads `content`: titles (first markdown heading, else the file name) come from `oracle_fts_content` (`c0` = id, `c1` = text), the first 1,000 characters, for the rows of the requested page only, by id.

A day with more than 5,000 documents is paged in time order (index order) instead of project order: sorting 514,602 rows for every page costs 100 to 220 ms; the index walk costs 0.2 ms at the top and about 130 to 250 ms at an offset of 250,000.

The page is DOM only (`time.mjs` and the `tt-*.mjs` modules named in `ui[]`); it never sets `innerHTML`: every string from a document goes in as a text node.

### Measured on the live database (read-only, 5.5 GB, 524,191 documents, this machine)

`bun scripts/bench.ts`, three runs; the spread is the OS page cache.

| query | time |
|---|---|
| `/days`, uncached (whole rollup, 187 days, 316 projects, 32 KiB) | 351 ms warm, 1,051 ms and 1,922 ms colder; 0.0 ms from the cache |
| `/day`, the 514,602-document day, a page of 50 | 10 to 21 ms (count 15 to 22 ms of it) |
| `/day`, an ordinary day (1 to 4 documents) | 0.1 to 3 ms |
| `/when`, 50 ids | 0.2 to 0.5 ms |

## Development

```
just test      # bun test: rollup, day page, titles, dates, steps, keys, UX rules, "the day list never reads content"
just check     # node --check on every .mjs, and the server files parse
just bench     # time the routes on a real database (read-only)
just install   # rsync this checkout into ~/.arra/plugins/time-travel (a no-op when it already is that folder)
```

`tests/ux-rules.test.ts` pins the page rules in the CSS and modules: dark thin scrollbars scoped to `.tt`, the hand on every clickable (buttons only, or the timeline's `role="button"`), colour on all four sides, spacing on the 4 / 8 / 12 / 16 / 24 / 32 / 48 scale, `min-width: 0` so nothing scrolls sideways, skeletons for loading. Every file stays at 250 lines or fewer.
