// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, makeCtx, newId, upsert } from './base'
import { num, patchRow } from './util'
import type { Store } from '../types'
import { completeAisleOrder, DEFAULT_AISLE_ORDER } from '../../domain/categories'

const toStore = (r: Record<string, unknown>): Store => ({
  id: r.id as string,
  name: r.name as string,
  lat: num(r.lat),
  lng: num(r.lng),
  updatedAt: Number(r.updated_at),
})

export function createStoreRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function get(id: string): Promise<Store | null> {
    const r = await db.get('SELECT * FROM store WHERE id=? AND deleted=0', [id])
    return r ? toStore(r) : null
  }
  async function all(): Promise<Store[]> {
    return (await db.all('SELECT * FROM store WHERE deleted=0 ORDER BY name COLLATE NOCASE, id')).map(toStore)
  }
  async function create(input: { name: string; lat?: number | null; lng?: number | null }): Promise<Store> {
    const id = newId('s_')
    await upsert(ctx, 'store', { id, name: input.name.trim() || 'Store', lat: input.lat ?? null, lng: input.lng ?? null })
    return (await get(id))!
  }
  async function update(id: string, patch: { name?: string; lat?: number | null; lng?: number | null }): Promise<Store | null> {
    const f: Record<string, string | number | null> = {}
    if (patch.name !== undefined) f.name = patch.name.trim() || 'Store'
    if (patch.lat !== undefined) f.lat = patch.lat
    if (patch.lng !== undefined) f.lng = patch.lng
    return (await patchRow(ctx, 'store', id, f)) ? get(id) : null
  }
  async function remove(id: string): Promise<boolean> {
    return db.transaction(async () => {
      const now = ctx.now()
      const r = await db.run('UPDATE store SET deleted=1, updated_at=? WHERE id=? AND deleted=0', [now, id])
      if (!r.changes) return false
      await db.run('UPDATE store_aisle SET deleted=1, updated_at=? WHERE store_id=? AND deleted=0', [now, id])
      await db.run('UPDATE list SET store_id=NULL, updated_at=? WHERE store_id=? AND deleted=0', [now, id])
      return true
    })
  }

  /** The store's walk order, always complete: saved aisles first, the rest in default order, 'other' last. */
  async function aisleOrder(storeId: string | null): Promise<string[]> {
    if (!storeId) return [...DEFAULT_AISLE_ORDER]
    const rows = await db.all<{ aisle: string }>('SELECT aisle FROM store_aisle WHERE store_id=? AND deleted=0 ORDER BY position, aisle', [storeId])
    return rows.length ? completeAisleOrder(rows.map((r) => r.aisle)) : [...DEFAULT_AISLE_ORDER]
  }

  /** Save a full order for the store. One row per aisle with id store:aisle, so devices converge per aisle. */
  async function setAisleOrder(storeId: string, order: readonly string[]): Promise<string[]> {
    const complete = completeAisleOrder([...new Set(order)])
    await db.transaction(async () => {
      for (let i = 0; i < complete.length; i++) {
        const aisle = complete[i]
        const prev = await db.get<{ label: string | null }>('SELECT label FROM store_aisle WHERE id=?', [`${storeId}:${aisle}`])
        await upsert(ctx, 'store_aisle', { id: `${storeId}:${aisle}`, store_id: storeId, aisle, position: i, label: prev?.label ?? null })
      }
    })
    return complete
  }

  /** Move one aisle to a new index (drag and drop). */
  async function moveAisle(storeId: string, aisle: string, toIndex: number): Promise<string[]> {
    const order = (await aisleOrder(storeId)).filter((a) => a !== aisle)
    order.splice(Math.max(0, Math.min(toIndex, order.length)), 0, aisle)
    return setAisleOrder(storeId, order)
  }

  /** Custom display names per aisle for this store ("Aisle 4 - Tins"). */
  async function labels(storeId: string): Promise<Record<string, string>> {
    const rows = await db.all<{ aisle: string; label: string }>('SELECT aisle, label FROM store_aisle WHERE store_id=? AND deleted=0 AND label IS NOT NULL', [storeId])
    return Object.fromEntries(rows.map((r) => [r.aisle, r.label]))
  }
  async function setLabel(storeId: string, aisle: string, label: string | null): Promise<void> {
    const order = await aisleOrder(storeId)
    await setAisleOrder(storeId, order)
    await patchRow(ctx, 'store_aisle', `${storeId}:${aisle}`, { label: label?.trim() || null })
  }

  return { get, all, create, update, remove, aisleOrder, setAisleOrder, moveAisle, labels, setLabel }
}
export type StoreRepo = ReturnType<typeof createStoreRepo>
