// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Row exchange for the blob sync: collect what changed, apply what arrived.
 *
 * Transport (HTTP, outbox, cursors) is not here; see docs/merge-semantics.md.
 * Applying is safe to repeat and order-independent because every table merges
 * with a commutative function (domain/merge.ts). Remote rows are untrusted:
 * only known columns are written, values must be plain scalars, and a bad row
 * is counted and skipped, never allowed to abort the batch.
 */
import type { Db, Row, SqlValue } from './db'
import { changedSince, makeCtx, type RepoOptions } from './repo/base'
import { SYNC_TABLES, type SyncTable } from './schema'
import { collapseDuplicates, contentClock, mergeItemRow, mergeLww, type ItemRow, type SyncMeta } from '../domain/merge'

export type Changes = Partial<Record<SyncTable, Row[]>>

export async function collectChanges(db: Db, since: number, opts?: RepoOptions): Promise<Changes> {
  return changedSince(makeCtx(db, opts), since, SYNC_TABLES) as Promise<Changes>
}

export interface ApplyReport {
  applied: Partial<Record<SyncTable, number>>
  /** Item ids where this device's newer-looking edit lost to a later remote edit. */
  overwrittenItems: string[]
  /** Duplicate open items folded together after the merge. */
  collapsed: string[]
  rejected: number
  /** Why rows were rejected (one entry per rejected row), so the sender can be fixed. */
  rejections: Array<{ table: SyncTable; id: string | null; reason: string }>
}

const isTable = (t: string): t is SyncTable => (SYNC_TABLES as readonly string[]).includes(t)
const scalar = (v: unknown): v is SqlValue => v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))

interface ColInfo {
  name: string
  notnull: number
  dflt_value: unknown
  pk: number
}
const infoCache = new WeakMap<Db, Map<string, ColInfo[]>>()
async function infoOf(db: Db, table: string): Promise<ColInfo[]> {
  let m = infoCache.get(db)
  if (!m) infoCache.set(db, (m = new Map()))
  let c = m.get(table)
  if (!c) m.set(table, (c = await db.all<ColInfo>(`PRAGMA table_info(${table})`)))
  return c
}
async function columnsOf(db: Db, table: string): Promise<string[]> {
  return (await infoOf(db, table)).map((c) => c.name)
}
/** Columns a row must carry: NOT NULL with no default (id and updated_at are checked separately). */
async function requiredOf(db: Db, table: string): Promise<string[]> {
  return (await infoOf(db, table)).filter((c) => c.notnull && c.dflt_value == null && c.name !== 'id' && c.name !== 'updated_at').map((c) => c.name)
}

async function write(db: Db, table: string, row: Row, cols: readonly string[]): Promise<void> {
  const use = cols.filter((c) => c in row)
  await db.run(
    `INSERT INTO ${table} (${use.join(',')}) VALUES (${use.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${use
      .filter((c) => c !== 'id')
      .map((c) => `${c}=excluded.${c}`)
      .join(',')}`,
    use.map((c) => row[c] as SqlValue),
  )
}

const sameRow = (a: Row, b: Row): boolean => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

export async function applyChanges(db: Db, changes: Changes, opts?: RepoOptions): Promise<ApplyReport> {
  const now = makeCtx(db, opts).now
  const report: ApplyReport = { applied: {}, overwrittenItems: [], collapsed: [], rejected: 0, rejections: [] }
  await db.transaction(async () => {
    const touchedLists = new Set<string>()
    for (const table of SYNC_TABLES) {
      const incoming = changes[table]
      if (!incoming?.length || !isTable(table)) continue
      const cols = await columnsOf(db, table)
      const required = await requiredOf(db, table)
      const reject = (id: unknown, reason: string): void => {
        report.rejected++
        report.rejections.push({ table, id: typeof id === 'string' ? id : null, reason })
      }
      for (const raw of incoming) {
        // Keep known columns only; refuse non-scalar values.
        const row: Row = {}
        let ok = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 200 && typeof raw.updated_at === 'number' && Number.isFinite(raw.updated_at)
        for (const c of cols) if (c in raw) {
          if (!scalar(raw[c])) ok = false
          row[c] = raw[c]
        }
        if (!ok) {
          reject(raw.id, 'bad id, bad updated_at or a non-scalar value')
          continue
        }
        const missing = required.filter((c) => raw[c] == null)
        if (missing.length) {
          reject(raw.id, `missing required column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`)
          continue
        }
        row.deleted = row.deleted ? 1 : 0
        try {
          const cur = await db.get(`SELECT * FROM ${table} WHERE id=?`, [row.id as string])
          let merged: Row = row
          if (cur) {
            merged = table === 'item'
              ? (mergeItemRow(cur as unknown as ItemRow, row as unknown as ItemRow) as unknown as Row)
              : (mergeLww(cur as unknown as SyncMeta, row as unknown as SyncMeta) as unknown as Row)
            if (table === 'item' && contentClock(cur as unknown as ItemRow) !== contentClock(row as unknown as ItemRow) && ['name', 'qty', 'unit', 'aisle', 'note', 'price_cents'].some((f) => cur[f] !== row[f]) && contentClock(merged as unknown as ItemRow) === contentClock(row as unknown as ItemRow)) {
              report.overwrittenItems.push(row.id as string)
            }
            if (sameRow(merged, cur)) continue
          }
          if (table === 'stock' && !merged.deleted) {
            const other = await db.get('SELECT * FROM stock WHERE normalized_name=? AND id<>? AND deleted=0', [merged.normalized_name as string, merged.id as string])
            if (other) {
              // Same stock name created on two devices: keep the smaller id, content of the fresher row, tombstone the other.
              const keep = (merged.id as string) < (other.id as string) ? (merged.id as string) : (other.id as string)
              const drop = keep === merged.id ? (other.id as string) : (merged.id as string)
              const fresher = mergeLww(merged as unknown as SyncMeta, other as unknown as SyncMeta) as unknown as Row
              const stamp = Math.max(merged.updated_at as number, other.updated_at as number)
              await write(db, table, { ...(drop === merged.id ? merged : other), deleted: 1, updated_at: stamp }, cols)
              await write(db, table, { ...fresher, id: keep, deleted: 0, updated_at: stamp }, cols)
              report.applied[table] = (report.applied[table] ?? 0) + 1
              continue
            }
          }
          await write(db, table, merged, cols)
          report.applied[table] = (report.applied[table] ?? 0) + 1
          if (table === 'item' && typeof merged.list_id === 'string') touchedLists.add(merged.list_id)
        } catch (e) {
          reject(raw.id, e instanceof Error ? e.message : 'write failed')
        }
      }
    }
    // Fold duplicate open items that two devices added concurrently.
    for (const listId of touchedLists) {
      const rows = (await db.all('SELECT * FROM item WHERE list_id=? AND deleted=0', [listId])) as unknown as ItemRow[]
      const res = collapseDuplicates(rows, now())
      if (!res.removed.length) continue
      const cols = await columnsOf(db, 'item')
      for (const r of res.rows) {
        const before = rows.find((x) => x.id === r.id)
        if (before && !sameRow(before as unknown as Row, r as unknown as Row)) await write(db, 'item', r as unknown as Row, cols)
      }
      report.collapsed.push(...res.removed)
    }
  })
  return report
}

// ── One list, for shared lists ────────────────────────

/** The `list` row and every `item` row of that list, tombstones included, as raw rows. Nothing else leaves the phone. */
export async function collectListRows(db: Db, listId: string): Promise<Changes> {
  const list = await db.all('SELECT * FROM list WHERE id=?', [listId])
  const item = await db.all('SELECT * FROM item WHERE list_id=? ORDER BY id', [listId])
  return { list, item }
}

/** Keeps only the `list` row with that id and the `item` rows with that `list_id`; every other table and row is dropped. */
export function filterToList(changes: Changes, listId: string): Changes {
  return {
    list: (changes.list ?? []).filter((r) => r.id === listId),
    item: (changes.item ?? []).filter((r) => r.list_id === listId),
  }
}
