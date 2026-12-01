# Data model

SQLite on device. Source of truth is `src/data/schema.ts` (versioned migrations, never edit a shipped one).

## Conventions
- Every synced table has `id TEXT PRIMARY KEY`, `updated_at` (epoch ms) and `deleted` (0/1). Deletes are soft (tombstones sync).
- `aisle` columns hold stable keys (`produce`, `dairy_eggs` ...), never translated labels. Labels live in the app.
- Quantity is `qty REAL` (nullable = "no amount") plus `unit` (canonical key from `domain/units.ts`, nullable = a count of things). Money is integer cents; the currency is a setting.
- Names are stored as typed; `normalized_name` is `canonicalKey(name)` (lowercase, accents stripped, plurals folded) and is the identity for merging and stock.

## Tables
13 tables: nine synced (`store` to `setting`) and four local only (`handoff_log`, `local_kv`, `share_link`, `trip`).

| Table | Purpose | Notable columns |
| --- | --- | --- |
| `list` | a shopping list | `store_id` (sorts by that store's aisles), `share_id` (set once shared), `archived`, `position`, `due_at` |
| `item` | a line on a list | `qty`, `unit`, `aisle`, `note`, `price_cents`; `checked`, `unavailable` ("not here"), `checked_at` (clock of the tick, merge rule 2), `content_updated_at` (clock of everything but the tick, merge rule 1; migration 2), `checked_by`, `added_by` (the name the phone's owner set in Settings, or none); `source_app` / `source_ref` / `source_title` (who put it here: `recpy`, `stock`, `template`, `manual`, `v1`) |
| `store` | a shop | `name`, `lat`, `lng` |
| `store_aisle` | aisle order per store | one row per (store, aisle): `id = store_id:aisle`, `position`, optional `label`. A store with no rows uses the default walk order. `other` is always last |
| `template`, `template_item` | reusable lists | one line per canonical name; applying a template adds amounts to what is already open |
| `stock` | pantry: have / use soon / need | `status`, `qty` (on hand; for `need` the amount wanted), `unit`, `aisle`, `best_before` (`YYYY-MM-DD`); unique live `normalized_name` |
| `category_override` | the user's corrections to the categoriser | `id = canonicalKey(name)`, `aisle`; written when an item is moved to another aisle |
| `setting` | key/value | `id = key`, `value` JSON |
| `handoff_log` | local only | `id = event id`; makes `applyAddItems` idempotent; `ignored:<id>` rows note events that were not applied |
| `local_kv` | local only | namespaced JSON values for UI state, hints, drafts and preferences |
| `share_link` | local only | one row per shared list on this phone; `known` maps `<table>:<id>` to the hash last exchanged with the server |
| `trip` | local only | one row per finished shop; `ticks` is JSON, `decision` is `saved`, `kept` or none |

## Stock rules
- `have`: in the cupboard. `soon`: in the cupboard, use first (a recipe that uses it reports it in `usesSoon`). `need`: out; `needsToList` puts it on the list once.
- **Recipe list arrives** (`applyAddItems`, `planFromStock`): each ingredient is matched to stock by `matchKey` (canonical key without descriptors such as fresh/large/chopped). No row or `need` -> add in full. `have`/`soon` with unknown amount -> covered, not added. Known amount in a comparable unit -> add only the shortfall (stock is consumed across lines of the same recipe). Units that cannot be compared (400 g needed, 2 cans on hand) -> added in full with the note "check stock": an ingredient is never hidden unless we can show it is covered.
- **Trip finished** (`finishTrip`): ticked items become `have`; amounts add to what was on hand; a `need` row restarts from the bought amount. "Not here" items stay on the list or are removed.

## Aisle order
`stores.aisleOrder(storeId)` always returns a complete order: the saved aisles first, then every missing aisle in default position, `other` last. `setAisleOrder` rewrites all rows so the order is explicit; `moveAisle` moves one aisle (drag and drop). Custom labels ("Aisle 4: tins") are per store.

## Categoriser
`categorise(name, { overrides })`: user override, else the longest keyword phrase in the name (later word wins ties: "chicken stock" is stock, "milk chocolate" is chocolate), with modifiers: `frozen` forces frozen, `canned`/`tinned` move fresh things to the pantry, `dried` moves produce to the pantry. English table (900+ entries) plus a small Spanish seed. A test fails if an entry appears in two aisles or is shadowed by another entry.

## Not in this layer
HTTP transport and server membership (see `src/share/` and `docs/api.md`), accounts, AI categorisation, UI state, notifications, store geofencing.

## Names, units and identity
- Names are normalised per Unicode: Latin accents fold (piña = pina), letters and digits of every other script are kept, so `хлеб` and `молоко` are different items. A name with no letters or digits has an empty key and is never merged.
- A unit that is not in `src/domain/units.ts` is never stored as a plain count. Via `items.add/update` and `applyAddItems` the amount is dropped and kept as text in the note ("2 smidgen"). Real but unusual units (`sprig`, `pinch`, `dash`, `handful`, `stalk`) are named units that only combine with themselves.
- One stock identity everywhere: `stockKey` (descriptors such as "fresh" stripped) is used by the recipe matcher, trip restocking, needs-to-list and the stock table's unique `normalized_name`.
- `applyChanges` reports `rejections` (table, id, reason) next to `rejected`; a row missing a NOT NULL column (e.g. `created_at`) is rejected up front with the column named.
