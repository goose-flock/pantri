// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Versioned SQLite migrations for Pantri v2.
 *
 * Rules (same as the rest of the flock):
 *  - Never edit a shipped migration; append a new one.
 *  - Every synced table carries id (TEXT pk), updated_at (epoch ms) and
 *    deleted (0/1) so a blob sync can push/pull any row and soft-delete it.
 *  - Quantities are REAL in the unit given by `unit`; money is integer cents.
 *  - `aisle` is a stable category key (see src/domain/categories.ts), never a
 *    translated label.
 */

export interface Migration {
  version: number
  name: string
  sql: string
}

const SYNC = `updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0`

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: `
-- ── Stores and their aisle order ────────────────────────────────────────────
CREATE TABLE store (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat REAL,
  lng REAL,
  ${SYNC}
);

-- One row per (store, aisle). id = store_id || ':' || aisle so two devices
-- that reorder the same store converge on the same rows.
CREATE TABLE store_aisle (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  aisle TEXT NOT NULL,
  position INTEGER NOT NULL,
  label TEXT,                                   -- optional custom display name
  ${SYNC}
);
CREATE INDEX idx_store_aisle_store ON store_aisle(store_id, position);

-- ── Lists and items ─────────────────────────────────────────────────────────
CREATE TABLE list (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  color TEXT,
  store_id TEXT,                                -- sorts the list by that store's aisle order
  due_at INTEGER,
  share_id TEXT,                                -- non-null once the list is shared; see docs/merge-semantics.md
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  ${SYNC}
);

CREATE TABLE item (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  qty REAL,
  unit TEXT,                                    -- canonical unit key (see src/domain/units.ts) or NULL
  aisle TEXT NOT NULL DEFAULT 'other',
  note TEXT,
  price_cents INTEGER,                          -- optional price of the whole line
  checked INTEGER NOT NULL DEFAULT 0,
  unavailable INTEGER NOT NULL DEFAULT 0,       -- "not here" at this store
  checked_at INTEGER,                           -- clock for checked + unavailable (merge rule 2)
  checked_by TEXT,                              -- device or user label, informational
  source_app TEXT,                              -- 'recpy', 'nibbl', 'goosie', 'stock', 'template', 'manual', ...
  source_ref TEXT,                              -- recipe id, template id, stock id
  source_title TEXT,                            -- recipe title, shown as "for Carbonara"
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  ${SYNC}
);
CREATE INDEX idx_item_list ON item(list_id, deleted, checked);
CREATE INDEX idx_item_name ON item(normalized_name);

-- ── Templates ───────────────────────────────────────────────────────────────
CREATE TABLE template (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  ${SYNC}
);

CREATE TABLE template_item (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  name TEXT NOT NULL,
  qty REAL,
  unit TEXT,
  aisle TEXT NOT NULL DEFAULT 'other',
  note TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  ${SYNC}
);
CREATE INDEX idx_template_item_template ON template_item(template_id, position);

-- ── Pantry stock: have / use soon / need ────────────────────────────────────
CREATE TABLE stock (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'have',          -- have | soon | need
  qty REAL,                                     -- NULL = "I have some", amount unknown
  unit TEXT,
  aisle TEXT NOT NULL DEFAULT 'other',
  best_before TEXT,                             -- 'YYYY-MM-DD', optional
  ${SYNC}
);
CREATE UNIQUE INDEX idx_stock_name ON stock(normalized_name) WHERE deleted = 0;

-- ── Categoriser overrides: "milk always goes to Dairy at my shop" ───────────
CREATE TABLE category_override (
  id TEXT PRIMARY KEY,                          -- normalized name
  aisle TEXT NOT NULL,
  ${SYNC}
);

CREATE TABLE setting (
  id TEXT PRIMARY KEY,                          -- key
  value TEXT NOT NULL,                          -- JSON
  ${SYNC}
);

-- ── Local only (never synced) ───────────────────────────────────────────────
-- Idempotency log for incoming handoffs (docs/handoff.md): one row per event id.
CREATE TABLE handoff_log (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  list_id TEXT,
  applied_at INTEGER NOT NULL,
  result TEXT NOT NULL                          -- JSON summary
);
`,
  },
  {
    version: 2,
    name: 'item content clock',
    sql: `
-- Merge rule 1 clock: stamped by edits, moves, reorders and deletes, NOT by ticks (docs/merge-semantics.md).
ALTER TABLE item ADD COLUMN content_updated_at INTEGER;
UPDATE item SET content_updated_at = updated_at;
`,
  },
  {
    version: 3,
    name: 'local state',
    sql: `
-- ── Local only (never synced): not in SYNC_TABLES ───────────────────────────
-- Namespaced JSON values: ui.*, hint.*, device.*, walk.*, draft.*, pref.* (repos.local).
CREATE TABLE local_kv (
  id TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- One row per shared list on this phone. "known" maps "<table>:<id>" to the hash of the last
-- version of that row exchanged with the server.
CREATE TABLE share_link (
  list_id TEXT PRIMARY KEY,
  share_id TEXT NOT NULL,
  code TEXT NOT NULL,
  token TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  known TEXT NOT NULL DEFAULT '{}',
  peers INTEGER NOT NULL DEFAULT 1,
  last_sync_at INTEGER,
  state TEXT NOT NULL DEFAULT 'ok'
);

-- The trip log: one row per finished shop. "ticks" is JSON (TripTick[]); "decision" is 'saved' | 'kept' | NULL.
CREATE TABLE trip (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  store_id TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  walk INTEGER NOT NULL DEFAULT 0,
  open_at_start INTEGER NOT NULL DEFAULT 0,
  ticks TEXT NOT NULL,
  decision TEXT
);
CREATE INDEX idx_trip_store ON trip(store_id, finished_at);
CREATE INDEX idx_trip_list ON trip(list_id, finished_at);

-- Who added the item (the phone's name, or NULL). An ordinary synced column of item: it travels in the row and the
-- merge treats it as content.
ALTER TABLE item ADD COLUMN added_by TEXT;
`,
  },
]

/** Tables that take part in sync (everything except the local-only ones below). */
export const SYNC_TABLES = [
  'store', 'store_aisle', 'list', 'item', 'template', 'template_item',
  'stock', 'category_override', 'setting',
] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

/** All tables, for tests and docs. */
export const ALL_TABLES = [...SYNC_TABLES, 'handoff_log', 'local_kv', 'share_link', 'trip'] as const
