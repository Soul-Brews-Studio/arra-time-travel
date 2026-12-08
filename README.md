# time-travel

Memory > **Time** for arra Studio: search the memory by the rarest literal you remember, see when it happened on a day-by-day timeline, step through the days and read what arrived. It replaces the Map globe, which drew 50,000 dots and answered nothing. A document is on the day its file path names, not the day it was indexed.

## Install

```
maw plugin install Soul-Brews-Studio/arra-time-travel
arra plugin install Soul-Brews-Studio/arra-time-travel
```

Update: `maw plugin update time-travel`

No restart: the **Time** tab appears under Memory (`/map?view=time`). The server side needs Bun (it opens the arra database with `bun:sqlite`).

## Use

- type the rarest word you remember and press Enter (`/` focuses the box): the hits are a list (type, project, title, day) and red ticks on the timeline at their days; the query is in the URL as `&q=`
- the timeline has one bar per day, stacked by type (learning, retro, principle, pattern); **log** keeps a one-document day visible beside a 6,000-document day, **linear** is to scale; hover for the counts, click to pick a day
- the day view lists that day's files grouped by project, one row per `source_file` (50 files to a page; a file that was split into chunks shows **×3**), and says "396 documents in 30 files"; the day is in the URL as `&day=YYYY-MM-DD`, so a day is a link
- search hits are grouped the same way: one row per file, "100 hits in 36 files"
- beside the timeline, **N undated: indexed in bulk on 2026-08-20** opens the documents that have no day of their own, paged in time order (`&day=undated`)
- ← → one day with documents, Shift+← → a week, **Play** (or `p`) walks forward a day every 600 ms and stops at the end
- the "as of" line says how many dated documents existed by the end of the selected day and which 5 projects had the most by then, then the undated count, stated separately
- click a row or a hit to read it in the side panel (plain text, line breaks kept); a file with several chunks opens on the first and steps through the rest with ‹ › (or `[` and `]`); Esc closes it and puts the focus back
- under 600 px wide the search box gets its own full-width row under the title row; every axis label stays inside the timeline's box
- everything works with the keyboard alone; every panel has a loading, empty and error state

## Sound

Hear the memory grow. The speaker button beside Play turns sound on (off by default, remembered in `localStorage` as `tt-sound`); then each step of Play, and each ← / → step, plays the day as a short chord (about 420 ms, so it ends before the next 600 ms step).

- **pitch**: the day's document count, on a log scale over all days, mapped onto the C major pentatonic from C3 to C6: busier days sound higher, and any run of days sounds musical
- **voices**: one per type present, with its own timbre: learning sine, retro triangle, principle square (low), pattern sawtooth (low), anything else a sine an octave lower; each voice's gain is that type's share of the day, and the voices form a chord inside the scale
- **silence**: an empty day plays nothing, and the undated list never plays; a day that holds a search hit adds a soft C6 ping (80 ms)
- **safe**: Web Audio only, no files; the audio starts from a click or a key press, ramps in 10 ms and out 250 ms (no clicks), master gain 0.18 through a compressor; it stops when Play stops, when the page unmounts and when the tab is hidden

The mapping is `tt-sound-map.mjs` (pure, tested); `tt-sound.mjs` is the thin Web Audio layer.

## Config

| setting | default | |
|---|---|---|
| `config.tzOffsetMinutes` in `plugin.json`, or env `TIME_TRAVEL_TZ_OFFSET_MINUTES` | `0` | minutes east of UTC that a `created_at` day is counted in; `420` gives Bangkok days. A date in a path is a plain date and does not move |
| env `ORACLE_DB_PATH` | | the database file; else `$ORACLE_DATA_DIR/oracle.db`, else `~/.arra-oracle-v2/oracle.db` |
| env `TIME_TRAVEL_CACHE` | `<data dir>/time-travel-index.json` | where the persisted day index is written (the data dir is `$ORACLE_DATA_DIR`, else the database's folder) |
| header `x-oracle-tenant` | `default` | which tenant's documents are counted |

The loader hands a route handler the manifest's own `config` only, not the values saved on the Plugins page, so there is no `configSchema` to edit: change `plugin.json` or the env.

## How it works

**Which day a document is on.** Its `created_at` cannot say: on the live database 514,602 of 524,191 documents carry the day of one re-index. So:

1. the date in its `source_file` path: the first `YYYY-MM/DD/` (the vault layout `ψ/memory/retrospectives/2026-08/14/…`), else the first `YYYY-MM-DD` anywhere in the path; years 2000 to 2099, a real calendar day
2. else the day of `created_at`, unless that day is a **bulk day**: a `created_at` day holding more than 25% of all documents (found from the data, not named in the code). Such a document is **undated**.

Live: 231,162 documents get a path date, 4,778 a `created_at` day, 288,251 are undated; 297 days from 2025-07-11 to 2026-08-20, the biggest day 6,356.

**The index.** One pass over `rowid, source_file, created_at, type, project` (never `content`), 20,000 rows at a time with the event loop released between chunks, builds per day the counts (documents, files, per type, per project) and the rowids in display order (project then the file's first moment; undated: time), with the chunk count of each file run. It is kept in memory, and written to `time-travel-index.json` beside the database, keyed by tenant, zone, rule and `count(*)` + `max(rowid)`: a restart reads the file instead of scanning, and a changed key rescans. Every 5 minutes the key is checked (about 13 ms); only a change rescans. A scan that outlives the loader's 5 s handler timeout still finishes and fills the cache for the retry. Limit: an edit in place of `source_file` or `created_at` that keeps the count and the max rowid is not seen until a restart with a different key.

Three read-only routes, mounted by the loader at exactly the `path` written in `plugin.json`:

| route | answers |
|---|---|
| `GET /api/plugins/time-travel/days` | one row per day: `day`, `total` (documents), `files`, per `types`, per project `[index into projects, documents, files]`; `dated`; the `undated` block with its `bulk` days |
| `GET /api/plugins/time-travel/day?day=YYYY-MM-DD\|undated&limit=&offset=` | one page of that day's files (limit and offset count files; 50 default, 200 max): `id` (its first chunk), `ids` (its chunks, at most 100), `chunks`, `type project source_file title created_at by`; plus `total` documents and `files`. The rows are read `WHERE rowid IN (…)` |
| `GET /api/plugins/time-travel/when?ids=a,b,c` | the day of up to 100 documents, by the same rule: the days of a search's hits (`/api/search` has no date) |

The database is opened **read-only** (`new Database(path, { readonly: true })`, `busy_timeout = 5000`, once) and filtered by `tenant_id`. The day list never reads `content`: titles (first markdown heading, else the file name) come from `oracle_fts_content` (`c0` = id, `c1` = text), the first 1,000 characters, for the rows of the requested page only, by id.

The page is DOM only (`time.mjs` and the `tt-*.mjs` modules named in `ui[]`); it never sets `innerHTML`: every string from a document goes in as a text node.

### Measured on the live database (read-only, 5.5 GB, 524,191 documents, this machine)

`bun scripts/bench.ts` (the index file went to a scratch path, not the data dir).

| step | time |
|---|---|
| `/days` cold: scan all rows, place, group by file, sort, build, write the 3.6 MiB file | 332 to 368 ms |
| `/days` after a restart (file read, key matches) | 18 ms |
| `/days` after 5 minutes in memory (key check only, nothing changed) | 13 ms |
| `/days` from memory | 0.0 ms (payload 62 KiB) |
| `/day`, the busiest day (6,356 documents in 1,763 files), a page of 50 files | 0.5 to 1.2 ms |
| `/day`, `undated` (288,251 documents), any page | 0.0 to 1.1 ms |
| `/when`, 50 ids | 0.3 ms |

Before the change (placing by `created_at` alone) `/days` took 351 to 1,922 ms and a page of the 514,602-document day 10 to 21 ms.

## Development

```
just test      # bun test: path dates, placement, the index and its persisted file, day pages, titles, steps, keys, UX rules, "the day list never reads content"
just check     # node --check on every .mjs, and the server files parse
just bench     # time the routes on a real database (read-only)
just install   # rsync this checkout into ~/.arra/plugins/time-travel (a no-op when it already is that folder)
```

`tests/ux-rules.test.ts` pins the page rules in the CSS and modules: dark thin scrollbars scoped to `.tt`, the hand on every clickable (buttons only, or the timeline's `role="button"`), colour on all four sides, spacing on the 4 / 8 / 12 / 16 / 24 / 32 / 48 scale, `min-width: 0` so nothing scrolls sideways, skeletons for loading. Every file stays at 250 lines or fewer.

Versioning: CalVer `yy.m.d-alpha.HMM`, `just calver` to bump.
