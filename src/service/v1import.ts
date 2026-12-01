// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * One-time import of Pantri 1 data (the localStorage / sync-code JSON shape).
 * Ids are kept, so running it twice updates instead of duplicating.
 */
import type { Repos } from '../data/repo'
import { upsert, makeCtx } from '../data/repo/base'
import { V1_CATEGORY_MAP } from '../domain/categories'
import { parseQuantityText } from '../domain/parse'
import { canonicalKey } from '../domain/text'

export interface V1Item {
  id: string
  name: string
  quantity?: string
  notes?: string
  category?: string
  checked?: boolean
  unavailable?: boolean
  createdAt?: number
}
export interface V1List {
  id: string
  name: string
  icon?: string
  color?: string
  dueDate?: number
  createdAt?: number
  updatedAt?: number
  items?: V1Item[]
}

export interface V1ImportResult {
  lists: number
  items: number
  skipped: number
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export async function importV1Lists(repos: Repos, input: unknown): Promise<V1ImportResult> {
  const res: V1ImportResult = { lists: 0, items: 0, skipped: 0 }
  if (!Array.isArray(input)) return res
  const ctx = makeCtx(repos.db, { now: repos.now })
  await repos.db.transaction(async () => {
    let lp = 0
    for (const l of input as unknown[]) {
      if (!isObj(l) || typeof l.id !== 'string' || typeof l.name !== 'string') {
        res.skipped++
        continue
      }
      await upsert(ctx, 'list', {
        id: l.id,
        name: l.name.slice(0, 200) || 'List',
        icon: typeof l.icon === 'string' ? l.icon : null,
        color: typeof l.color === 'string' ? l.color : null,
        store_id: null,
        due_at: typeof l.dueDate === 'number' ? l.dueDate : null,
        share_id: null,
        position: lp++,
        archived: 0,
        created_at: typeof l.createdAt === 'number' ? l.createdAt : repos.now(),
      })
      res.lists++
      let ip = 0
      for (const i of Array.isArray(l.items) ? (l.items as unknown[]) : []) {
        if (!isObj(i) || typeof i.id !== 'string' || typeof i.name !== 'string' || !i.name.trim()) {
          res.skipped++
          continue
        }
        const q = typeof i.quantity === 'string' ? parseQuantityText(i.quantity) : null
        // A quantity that is not a clean number+unit ("a bunch") is kept as the note rather than lost.
        const qtyNote = typeof i.quantity === 'string' && i.quantity.trim() && !q ? i.quantity.trim() : null
        const notes = [typeof i.notes === 'string' ? i.notes.trim() : null, qtyNote].filter(Boolean).join('; ')
        const checked = i.checked === true
        const unavailable = i.unavailable === true && !checked
        const created = typeof i.createdAt === 'number' ? i.createdAt : repos.now()
        await upsert(ctx, 'item', {
          id: i.id,
          list_id: l.id,
          name: i.name.trim().slice(0, 200),
          normalized_name: canonicalKey(i.name),
          qty: q?.qty ?? null,
          unit: q?.unit ?? null,
          aisle: (typeof i.category === 'string' && V1_CATEGORY_MAP[i.category]) || 'other',
          note: notes || null,
          price_cents: null,
          checked: checked ? 1 : 0,
          unavailable: unavailable ? 1 : 0,
          checked_at: checked || unavailable ? created : null,
          checked_by: null,
          source_app: 'v1',
          source_ref: null,
          source_title: null,
          position: ip++,
          created_at: created,
        }, { content: true })
        res.items++
      }
    }
  })
  return res
}
