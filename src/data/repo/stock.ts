// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, makeCtx, newId, upsert } from './base'
import { num, patchRow, text } from './util'
import type { Stock } from '../types'
import { categorise } from '../../domain/categorise'
import { parseUnit } from '../../domain/units'
import { STOCK_STATUSES, stockKey, type StockLine, type StockStatus } from '../../domain/stockPlan'
import { createOverrideRepo } from './override'

export interface StockInput {
  name: string
  status?: StockStatus
  qty?: number | null
  unit?: string | null
  aisle?: string
  bestBefore?: string | null
}

const toStock = (r: Record<string, unknown>): Stock => ({
  id: r.id as string,
  name: r.name as string,
  normalizedName: r.normalized_name as string,
  status: r.status as StockStatus,
  qty: num(r.qty),
  unit: text(r.unit),
  aisle: r.aisle as string,
  bestBefore: text(r.best_before),
  updatedAt: Number(r.updated_at),
})

const isDay = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export function createStockRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)
  const overrides = createOverrideRepo(db, opts)

  async function get(id: string): Promise<Stock | null> {
    const r = await db.get('SELECT * FROM stock WHERE id=? AND deleted=0', [id])
    return r ? toStock(r) : null
  }
  async function byName(name: string): Promise<Stock | null> {
    const r = await db.get('SELECT * FROM stock WHERE normalized_name=? AND deleted=0', [stockKey(name)])
    return r ? toStock(r) : null
  }
  async function all(status?: StockStatus): Promise<Stock[]> {
    const rows = status
      ? await db.all('SELECT * FROM stock WHERE deleted=0 AND status=? ORDER BY aisle, name COLLATE NOCASE', [status])
      : await db.all('SELECT * FROM stock WHERE deleted=0 ORDER BY aisle, name COLLATE NOCASE')
    return rows.map(toStock)
  }

  /** Create the stock row for this name, or update the existing one (names are unique). */
  async function upsertByName(input: StockInput): Promise<Stock> {
    const name = input.name.trim().replace(/\s+/g, ' ')
    if (!name) throw new Error('stock name is empty')
    const key = stockKey(name)
    const status = input.status && STOCK_STATUSES.includes(input.status) ? input.status : undefined
    const u = input.unit ? parseUnit(input.unit) : null
    return db.transaction(async () => {
      const cur = await byName(name)
      const aisle = input.aisle ?? cur?.aisle ?? (categorise(name, { overrides: await overrides.map() }).aisle as string)
      await upsert(ctx, 'stock', {
        id: cur?.id ?? newId('k_'),
        name: cur?.name ?? name,
        normalized_name: key,
        status: status ?? cur?.status ?? 'have',
        qty: input.qty !== undefined ? (input.qty != null && input.qty >= 0 ? input.qty : null) : (cur?.qty ?? null),
        unit: input.unit !== undefined ? (typeof u === 'string' ? u : null) : (cur?.unit ?? null),
        aisle,
        best_before: input.bestBefore !== undefined ? (isDay(input.bestBefore) ? input.bestBefore : null) : (cur?.bestBefore ?? null),
      })
      return (await byName(name))!
    })
  }

  async function setStatus(id: string, status: StockStatus): Promise<Stock | null> {
    if (!STOCK_STATUSES.includes(status)) return null
    return (await patchRow(ctx, 'stock', id, { status })) ? get(id) : null
  }

  async function remove(id: string): Promise<boolean> {
    const r = await db.run('UPDATE stock SET deleted=1, updated_at=? WHERE id=? AND deleted=0', [ctx.now(), id])
    return r.changes > 0
  }

  /**
   * Change one row by id: any of name, status, amount, unit, aisle, best-before (a date or null). A new name that another
   * live row already has throws 'exists' and changes nothing. Returns the row, or null when it is gone.
   */
  async function update(id: string, patch: Partial<StockInput>): Promise<Stock | null> {
    const cur = await get(id)
    if (!cur) return null
    const fields: Record<string, string | number | null> = {}
    if (patch.name !== undefined) {
      const name = patch.name.trim().replace(/\s+/g, ' ')
      if (!name) throw new Error('stock name is empty')
      const key = stockKey(name)
      const other = await byName(name)
      if (other && other.id !== id) throw new Error('exists')
      fields.name = name
      fields.normalized_name = key
    }
    if (patch.status !== undefined && STOCK_STATUSES.includes(patch.status)) fields.status = patch.status
    if (patch.qty !== undefined) fields.qty = patch.qty != null && patch.qty >= 0 ? patch.qty : null
    if (patch.unit !== undefined) {
      const u = patch.unit ? parseUnit(patch.unit) : null
      fields.unit = typeof u === 'string' ? u : null
    }
    if (patch.aisle !== undefined) fields.aisle = patch.aisle
    if (patch.bestBefore !== undefined) fields.best_before = isDay(patch.bestBefore) ? patch.bestBefore : null
    await patchRow(ctx, 'stock', id, fields)
    return get(id)
  }

  /** Have/soon items whose best-before date is within `days` of `today` (YYYY-MM-DD), earliest first. Includes already expired. */
  async function expiring(today: string, days = 3): Promise<Stock[]> {
    if (!isDay(today)) return []
    const limit = new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10)
    const rows = await db.all(
      "SELECT * FROM stock WHERE deleted=0 AND status IN ('have','soon') AND best_before IS NOT NULL AND best_before<=? ORDER BY best_before, name",
      [limit],
    )
    return rows.map(toStock)
  }

  /** Undo of remove: the row comes back (a live row with the same name wins and the restore does nothing). */
  async function restore(id: string): Promise<boolean> {
    const r = await db.get('SELECT * FROM stock WHERE id=? AND deleted=1', [id])
    if (!r || (await byName(r.name as string))) return false
    const x = await db.run('UPDATE stock SET deleted=0, updated_at=? WHERE id=? AND deleted=1', [ctx.now(), id])
    return x.changes > 0
  }

  /** Stock in the shape the planner wants. */
  async function lines(): Promise<Array<StockLine & { aisle: string }>> {
    return (await all()).map((s) => ({ id: s.id, name: s.name, status: s.status, qty: s.qty, unit: s.unit, aisle: s.aisle }))
  }

  return { get, byName, all, upsertByName, update, setStatus, remove, restore, expiring, lines }
}
export type StockRepo = ReturnType<typeof createStockRepo>
