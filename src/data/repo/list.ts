// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, makeCtx, newId, upsert } from './base'
import { num, patchRow, text } from './util'
import type { List } from '../types'

export interface ListInput {
  name: string
  icon?: string | null
  color?: string | null
  storeId?: string | null
  dueAt?: number | null
  shareId?: string | null
}

const toList = (r: Record<string, unknown>): List => ({
  id: r.id as string,
  name: r.name as string,
  icon: text(r.icon),
  color: text(r.color),
  storeId: text(r.store_id),
  dueAt: num(r.due_at),
  shareId: text(r.share_id),
  position: Number(r.position),
  archived: bool(r.archived),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
})

export function createListRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function get(id: string): Promise<List | null> {
    const r = await db.get('SELECT * FROM list WHERE id=? AND deleted=0', [id])
    return r ? toList(r) : null
  }

  async function all(o: { archived?: boolean } = {}): Promise<List[]> {
    const rows = await db.all('SELECT * FROM list WHERE deleted=0 AND archived=? ORDER BY position, created_at, id', [o.archived ? 1 : 0])
    return rows.map(toList)
  }

  async function create(input: ListInput): Promise<List> {
    const id = newId('l_')
    const pos = await db.get<{ m: number | null }>('SELECT MAX(position) AS m FROM list WHERE deleted=0')
    const now = ctx.now()
    await upsert(ctx, 'list', {
      id,
      name: input.name.trim() || 'List',
      icon: input.icon ?? null,
      color: input.color ?? null,
      store_id: input.storeId ?? null,
      due_at: input.dueAt ?? null,
      share_id: input.shareId ?? null,
      position: (pos?.m ?? -1) + 1,
      archived: 0,
      created_at: now,
    })
    return (await get(id))!
  }

  async function update(id: string, patch: Partial<ListInput> & { archived?: boolean }): Promise<List | null> {
    const f: Record<string, string | number | null> = {}
    if (patch.name !== undefined) f.name = patch.name.trim() || 'List'
    if (patch.icon !== undefined) f.icon = patch.icon
    if (patch.color !== undefined) f.color = patch.color
    if (patch.storeId !== undefined) f.store_id = patch.storeId
    if (patch.dueAt !== undefined) f.due_at = patch.dueAt
    if (patch.shareId !== undefined) f.share_id = patch.shareId
    if (patch.archived !== undefined) f.archived = patch.archived ? 1 : 0
    if (!(await patchRow(ctx, 'list', id, f))) return null
    return get(id)
  }

  /** Soft-delete the list and all its items in one transaction. */
  async function remove(id: string): Promise<boolean> {
    return db.transaction(async () => {
      const now = ctx.now()
      const r = await db.run('UPDATE list SET deleted=1, updated_at=? WHERE id=? AND deleted=0', [now, id])
      if (!r.changes) return false
      await db.run('UPDATE item SET deleted=1, updated_at=?, content_updated_at=? WHERE list_id=? AND deleted=0', [now, now, id])
      return true
    })
  }

  async function reorder(ids: string[]): Promise<void> {
    await db.transaction(async () => {
      for (let i = 0; i < ids.length; i++) await patchRow(ctx, 'list', ids[i], { position: i })
    })
  }

  return { get, all, create, update, remove, reorder }
}
export type ListRepo = ReturnType<typeof createListRepo>
