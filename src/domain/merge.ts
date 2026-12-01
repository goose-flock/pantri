// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Shared-list merge semantics. CRDT-free: every row converges by a pure,
 * commutative, associative and idempotent function, so devices can exchange
 * rows in any order, any number of times, and end up identical.
 * The rules are written down in docs/merge-semantics.md; keep both in step.
 */
import { addQty, convert, compatible } from './units'
import { canonicalKey } from './text'

export interface SyncMeta {
  id: string
  updated_at: number
  deleted: number
}

export interface ItemRow extends SyncMeta {
  list_id: string
  name: string
  normalized_name: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
  price_cents: number | null
  checked: number
  unavailable: number
  checked_at: number | null
  checked_by: string | null
  source_app: string | null
  source_ref: string | null
  source_title: string | null
  position: number
  created_at: number
  /** Who added it (device name). Ordinary content: travels with the winning row. Rows from older senders lack it. */
  added_by?: string | null
  /** Clock of rule 1 (content). Not stamped by ticks. Rows from older senders may lack it: updated_at stands in. */
  content_updated_at?: number | null
}

/** Fields owned by the "state" clock (rule 2): checked, unavailable, checked_at, checked_by. */
const STATE_FIELDS = ['checked', 'unavailable', 'checked_at', 'checked_by'] as const
const CONTENT_FIELDS = ['name', 'qty', 'unit', 'aisle', 'note', 'price_cents'] as const

/** Total order over arbitrary row content, used only to break exact ties deterministically. */
function canon(row: object): string {
  const o = row as Record<string, unknown>
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k] ?? null]))
}

/**
 * Generic last-write-wins for any synced row (lists, stores, templates, stock,
 * settings ...). Higher updated_at wins. On an exact tie a tombstone beats a
 * live row, then the lexicographically larger canonical form wins, so the result
 * does not depend on argument order.
 */
export function mergeLww<T extends SyncMeta>(a: T, b: T, tieKey: (row: T) => string = canon): T {
  if (a.updated_at !== b.updated_at) return a.updated_at > b.updated_at ? a : b
  if (a.deleted !== b.deleted) return a.deleted > b.deleted ? a : b
  return tieKey(a) >= tieKey(b) ? a : b
}

/** Tie-break key for items: content only, so a row that already absorbed another side's state still ties the same way. */
function itemContentKey(r: ItemRow): string {
  const o = r as unknown as Record<string, unknown>
  const skip = new Set<string>([...STATE_FIELDS, 'created_at', 'updated_at', 'content_updated_at', 'deleted'])
  return JSON.stringify(Object.keys(o).filter((k) => !skip.has(k)).sort().map((k) => [k, o[k] ?? null]))
}

/** Content clock of an item row (rule 1). Falls back to updated_at for rows without one. */
export const contentClock = (r: Pick<ItemRow, 'updated_at' | 'content_updated_at'>): number => r.content_updated_at ?? r.updated_at

/** Rule 1 winner: later content clock, then tombstone, then canonical order (argument order never matters). */
function contentWinner(a: ItemRow, b: ItemRow): ItemRow {
  const ca = contentClock(a)
  const cb = contentClock(b)
  if (ca !== cb) return ca > cb ? a : b
  if (a.deleted !== b.deleted) return a.deleted > b.deleted ? a : b
  return itemContentKey(a) >= itemContentKey(b) ? a : b
}

const stateRank = (r: ItemRow): number => (r.checked ? 2 : 0) + (r.unavailable ? 1 : 0)

/** Sort key of the state clock: later checked_at wins, then checked > checked+unavailable... see rank. */
function stateKey(r: ItemRow): [number, number, string] {
  return [r.checked_at ?? -1, stateRank(r), r.checked_by ?? '']
}

function cmpKey(a: [number, number, string], b: [number, number, string]): number {
  return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)
}

/**
 * Merge two versions of the same item row.
 *
 *  1. Content (name, qty, unit, aisle, note, price, source, position, deleted)
 *     is last-write-wins on content_updated_at (a clock that ticks do NOT
 *     stamp, so a tick on a stale copy cannot clobber a later edit), with the
 *     tie-breaks of mergeLww.
 *  2. Checked state (checked, unavailable, checked_at, checked_by) has its own
 *     clock, checked_at, and is decided separately from rule 1: a later tick at
 *     the shelf is not lost because someone else renamed the item afterwards.
 *     On equal checked_at: checked beats "not here" beats open (a bought item
 *     must not be bought twice), then checked_by decides.
 *  3. A tombstone is just content (rule 1): the later of "delete" and "edit" wins.
 *  4. created_at keeps the earliest value, updated_at the latest.
 */
export function mergeItemRow(a: ItemRow, b: ItemRow): ItemRow {
  const winner = contentWinner(a, b)
  const state = cmpKey(stateKey(a), stateKey(b)) >= 0 ? a : b
  const out: ItemRow = { ...winner }
  for (const f of STATE_FIELDS) (out as unknown as Record<string, unknown>)[f] = state[f]
  out.created_at = Math.min(a.created_at, b.created_at)
  out.updated_at = Math.max(a.updated_at, b.updated_at)
  // Only materialise the column when a side carries it (rows from older senders keep their shape).
  if (a.content_updated_at != null || b.content_updated_at != null) out.content_updated_at = Math.max(contentClock(a), contentClock(b))
  return out
}

const sameRow = (a: ItemRow, b: ItemRow): boolean => canon(a) === canon(b)

export interface ItemMergeResult {
  /** Union of both sides, merged per id, in a stable order. */
  merged: ItemRow[]
  /** Rows whose merged value differs from `local` (what to write). */
  changed: ItemRow[]
  /** Ids where the losing side had different content (an edit was overwritten). */
  overwritten: string[]
}

export function mergeItems(local: readonly ItemRow[], remote: readonly ItemRow[]): ItemMergeResult {
  const byId = new Map<string, ItemRow>(local.map((r) => [r.id, r]))
  const overwritten: string[] = []
  for (const r of remote) {
    const cur = byId.get(r.id)
    if (!cur) {
      byId.set(r.id, r)
      continue
    }
    const m = mergeItemRow(cur, r)
    if (contentClock(cur) !== contentClock(r) && CONTENT_FIELDS.some((f) => cur[f] !== r[f])) overwritten.push(r.id)
    byId.set(r.id, m)
  }
  const localById = new Map(local.map((r) => [r.id, r]))
  const merged = [...byId.values()].sort(compareItems)
  const changed = merged.filter((m) => {
    const l = localById.get(m.id)
    return !l || !sameRow(l, m)
  })
  return { merged, changed, overwritten }
}

/** Display order: position, then creation time, then id. */
export function compareItems(a: ItemRow, b: ItemRow): number {
  return a.position - b.position || a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export interface CollapseResult {
  rows: ItemRow[]
  /** Ids turned into tombstones. */
  removed: string[]
}

/**
 * After a merge, two people may each have added "milk" as different rows. Fold
 * live, unchecked, same-list rows with the same name and compatible unit into
 * the earliest one. Quantity rule: the LARGER of the two, not the sum, because
 * concurrent adds of the same thing almost always mean the same need. Anything
 * checked or "not here" is left alone (it is history). `now` stamps tombstones.
 */
export function collapseDuplicates(rows: readonly ItemRow[], now: number): CollapseResult {
  const groups = new Map<string, ItemRow[]>()
  for (const r of rows) {
    if (r.deleted || r.checked || r.unavailable) continue
    const key = r.normalized_name || canonicalKey(r.name)
    if (!key) continue // never merge on an empty key
    const k = `${r.list_id}\u0000${key}`
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  const replace = new Map<string, ItemRow>()
  const removed: string[] = []
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const sorted = [...g].sort((x, y) => x.created_at - y.created_at || (x.id < y.id ? -1 : 1))
    let keeper = sorted[0]
    for (const other of sorted.slice(1)) {
      if (!compatible(keeper.unit, other.unit)) continue
      let qty = keeper.qty
      let unit = keeper.unit
      if (other.qty != null) {
        if (qty == null) {
          // The keeper had no amount: take the other amount together with its own unit, unconverted.
          qty = other.qty
          unit = other.unit
        } else {
          const o = convert(other.qty, other.unit, keeper.unit)
          if (o == null) continue
          qty = Math.max(qty, o)
        }
      }
      keeper = { ...keeper, qty, unit, updated_at: Math.max(keeper.updated_at, now), content_updated_at: Math.max(contentClock(keeper), now) }
      replace.set(keeper.id, keeper)
      replace.set(other.id, { ...other, deleted: 1, updated_at: now, content_updated_at: Math.max(contentClock(other), now) })
      removed.push(other.id)
    }
  }
  return { rows: rows.map((r) => replace.get(r.id) ?? r), removed }
}

/** Sum rule used when ADDING to an existing line on this device (not a merge): see addQty. */
export function addInto(existing: Pick<ItemRow, 'qty' | 'unit'>, add: Pick<ItemRow, 'qty' | 'unit'>) {
  return addQty(existing, add)
}
