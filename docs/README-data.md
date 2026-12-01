# Data layer

Plain TypeScript, no React, no Expo. Everything runs headless under `npm test` (vitest on Node, `node:sqlite` for the database).
The only app-side piece is `openDb()` in `src/data/db.ts` (expo-sqlite, loaded lazily).

```
text / links / other apps              domain (pure)                         data + services
─────────────────────────              ─────────────                         ───────────────
"2 kg rice, milk x2"  ── parse.ts ──▶ ParsedItem ─┐
pantri.add_items (flock-link) ── handoff.ts toIngredients ─▶ stockPlan.ts ─▶ service/kitchen.ts ─▶ repo/* ─▶ SQLite (schema.ts)
item name ── categorise.ts (keywords.ts) ─▶ aisle key ───────────────────────▶ repo/item.ts          │
two devices' rows ── merge.ts ◀── data/sync.ts (collectChanges / applyChanges) ◀───────────────────────┘
list ── export.ts ─▶ CSV / text (text round-trips through parse.ts)
```

## Layout

| Path | What | Tests |
| --- | --- | --- |
| `src/domain/units.ts` | unit aliases, conversion inside mass/volume, add/subtract/tidy/format quantities | `units.test.ts` |
| `src/domain/text.ts` | `normalizeName`, plural-folding `stem`, `canonicalKey` (item and stock identity) | `units.test.ts` |
| `src/domain/categories.ts` | 15 aisle keys, labels, default walk order, v1 category map, `groupByAisle` | `units.test.ts` |
| `src/domain/keywords.ts`, `categorise.ts` | offline auto-categoriser: 900+ English keywords, small Spanish seed, longest-phrase-then-head-noun matching, frozen/canned/dried modifiers, user overrides | `categorise.test.ts` |
| `src/domain/parse.ts` | bulk-add and single-line parsing | `parse.test.ts` |
| `src/domain/stockPlan.ts` | the subtract-from-list rule, trip-to-stock, stock "need" to list | `stockPlan.test.ts` |
| `src/domain/merge.ts` | shared-list merge (see `merge-semantics.md`) | `merge.test.ts` (randomised law checks) |
| `src/domain/handoff.ts` | `pantri.add_items` input to ingredient lines (see `handoff.md`) | `handoff.test.ts` |
| `src/domain/export.ts` | CSV, text export, trip totals | `export.test.ts` |
| `src/data/schema.ts`, `db.ts` | 13 tables, migrations by `PRAGMA user_version`, `Db` adapter | `db.test.ts` |
| `src/data/repo/*` | repositories: list, item, store (aisle order), template, stock, override, setting | `lists-items.test.ts`, `stores-templates-stock.test.ts` |
| `src/data/sync.ts` | `collectChanges` / `applyChanges` using the merge rules; untrusted-input safe | `sync.test.ts` |
| `src/service/kitchen.ts` | bulk add, templates, stock to list, finish trip, `applyAddItems` (the handoff receiver), list view, export | `kitchen.test.ts` |
| `src/service/v1import.ts` | one-time import of lists from the earlier web version of Pantri (localStorage / sync-code JSON) | `v1import.test.ts` |

13 tables. Synced (9): `store`, `store_aisle`, `list`, `item`, `template`, `template_item`, `stock`, `category_override`, `setting`. Local only (4): `handoff_log`, `local_kv`, `share_link`, `trip`. Column detail is in `data-model.md`.

## Usage

```ts
const db = await openDb()                 // expo-sqlite, migrates
const repos = createRepos(db)
const list = await repos.lists.create({ name: 'Weekly' })
await bulkAdd(repos, list.id, '2 kg rice, milk x2, eggs')
await applyAddItems(repos, applyEvent, { currentListId })   // idempotent, subtracts pantry stock
const view = await listView(repos, list.id)          // grouped in the list's store order
await finishTrip(repos, list.id)                     // ticked items become "have"
```

Tests use `openMemoryDb()` and an injected clock (`createRepos(db, { now })`).

## Scripts

`npm run typecheck`, `npm test`, `npm run lint`.
