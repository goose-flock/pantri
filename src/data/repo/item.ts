// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, makeCtx, newId, upsert } from './base'
import { num, patchRow, text } from './util'
import type { Item, ItemDraft } from '../types'
import { categorise } from '../../domain/categorise'
import { canonicalKey } from '../../domain/text'
import { addQty, convert, parseUnit, tidy, type Qty } from '../../domain/units'
import { createOverrideRepo } from './override'
import type { ItemRow } from '../../domain/merge'

export const toItem = (r: Record<string, unknown>): Item => ({
  id: r.id as string,
  listId: r.list_id as string,
  name: r.name as string,
  normalizedName: r.normalized_name as string,
  qty: num(r.qty),
  unit: text(r.unit),
  aisle: r.aisle as string,
  note: text(r.note),
  priceCents: num(r.price_cents),
  checked: bool(r.checked),
  unavailable: bool(r.unavailable),
  checkedAt: num(r.checked_at),
  checkedBy: text(r.checked_by),
  sourceApp: text(r.source_app),
  sourceRef: text(r.source_ref),
  sourceTitle: text(r.source_title),
  addedBy: text(r.added_by),
  position: Number(r.position),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
})

const cleanQty = (q: number | null | undefined): number | null => (q != null && Number.isFinite(q) && q > 0 && q < 1_000_000 ? q : null)

/**
 * Coerce user/handoff input to a canonical qty + unit. An unrecognised unit is
 * never turned into a plain count (2 "sprig-like thing" must not sum with 2
 * apples): the amount is dropped with the unit and kept as text in `extraNote`.
 */
function cleanQtyUnit(qtyIn: number | null | undefined, unitIn: string | null | undefined): { qty: number | null; unit: string | null; extraNote: string | null } {
  const qty = cleanQty(qtyIn)
  const raw = unitIn?.trim()
  if (!raw) return { qty, unit: null, extraNote: null }
  const p = parseUnit(raw)
  if (typeof p === 'string') return { qty, unit: p, extraNote: null }
  if (p === null) return { qty, unit: null, extraNote: null } // "pcs": a plain count
  return { qty: null, unit: null, extraNote: qty != null ? `${qty} ${raw}` : raw }
}

export interface AddResult {
  item: Item
  /** True when the draft was folded into an existing open line (quantities added). */
  merged: boolean
}

/**
 * The larger of two amounts of the same thing: the new one is converted to the line's
 * unit, then tidied. A missing amount never wins over a given one. Null when the units cannot be combined (2 kg and 1 bunch).
 */
export function maxQty(a: Qty, b: Qty): Qty | null {
  if (a.qty == null && b.qty == null) return { qty: null, unit: a.unit ?? b.unit }
  if (a.qty == null) return { qty: b.qty, unit: b.unit }
  if (b.qty == null) return { qty: a.qty, unit: a.unit }
  const bInA = convert(b.qty, b.unit, a.unit)
  if (bInA === null) return null
  return tidy({ qty: Math.max(a.qty, bInA), unit: a.unit })
}

/** How a draft folds into an open line with the same name: add the amounts (default) or keep the larger. */
export type CombineMode = 'add' | 'max'

/** Options of `add` and `addMany`. */
export interface AddOptions {
  merge?: boolean
  combine?: CombineMode
  /**
   * A re-send key. When set, a draft folds only into an open line whose source_ref equals it, keeping the larger amount.
   * Lines from any other source (typed by hand, another recipe) are never touched; a new line is added beside them.
   */
  mergeSource?: string
}

export function createItemRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)
  const overrides = createOverrideRepo(db, opts)

  async function get(id: string): Promise<Item | null> {
    const r = await db.get('SELECT * FROM item WHERE id=? AND deleted=0', [id])
    return r ? toItem(r) : null
  }

  async function forList(listId: string, o: { includeChecked?: boolean } = {}): Promise<Item[]> {
    const rows = await db.all(
      `SELECT * FROM item WHERE list_id=? AND deleted=0${o.includeChecked === false ? ' AND checked=0' : ''} ORDER BY position, created_at, id`,
      [listId],
    )
    return rows.map(toItem)
  }

  /** Raw rows including tombstones, for sync and merge. */
  async function rows(listId: string): Promise<ItemRow[]> {
    return (await db.all('SELECT * FROM item WHERE list_id=?', [listId])) as unknown as ItemRow[]
  }

  /** Name search across lists (v1 had no search). */
  async function search(query: string, o: { listId?: string; limit?: number } = {}): Promise<Item[]> {
    const q = canonicalKey(query)
    if (!q) return []
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
    const rs = await db.all(
      `SELECT * FROM item WHERE deleted=0 AND normalized_name LIKE ? ESCAPE '\\'${o.listId ? ' AND list_id=?' : ''} ORDER BY updated_at DESC LIMIT ?`,
      o.listId ? [like, o.listId, o.limit ?? 50] : [like, o.limit ?? 50],
    )
    return rs.map(toItem)
  }

  /**
   * Add one item. With `merge` (default) an open line with the same name and a
   * combinable unit gets the quantity added instead of a duplicate row. `combine: 'max'` makes the line the larger of the
   * two amounts instead ("milk 2 l" onto 1 L gives 2 L, not 3 L). `mergeSource` limits the candidates to one source and
   * always keeps the larger amount.
   */
  async function add(listId: string, draft: ItemDraft, o: AddOptions = {}): Promise<AddResult> {
    const name = draft.name.trim().replace(/\s+/g, ' ')
    if (!name) throw new Error('item name is empty')
    const key = canonicalKey(name)
    const { qty, unit, extraNote } = cleanQtyUnit(draft.qty, draft.unit)
    const noteIn = [draft.note?.trim(), extraNote].filter(Boolean).join('; ') || null

    return db.transaction(async () => {
      if (o.merge !== false && key) {
        const cands = await db.all(
          `SELECT * FROM item WHERE list_id=? AND normalized_name=? AND deleted=0 AND checked=0 AND unavailable=0${o.mergeSource != null ? ' AND source_ref=?' : ''} ORDER BY created_at, id`,
          o.mergeSource != null ? [listId, key, o.mergeSource] : [listId, key],
        )
        for (const c of cands) {
          const cur: Qty = { qty: num(c.qty), unit: text(c.unit) }
          const sum = o.combine === 'max' || o.mergeSource != null ? maxQty(cur, { qty, unit }) : addQty(cur, { qty, unit })
          if (!sum) continue
          const f: Record<string, string | number | null> = { qty: sum.qty, unit: sum.unit }
          if (noteIn && !String(c.note ?? '').includes(noteIn)) f.note = c.note ? `${c.note}; ${noteIn}` : noteIn
          await patchRow(ctx, 'item', c.id as string, f, { content: true })
          return { item: (await get(c.id as string))!, merged: true }
        }
      }
      const aisle = draft.aisle ?? categorise(name, { overrides: await overrides.map() }).aisle
      const pos = await db.get<{ m: number | null }>('SELECT MAX(position) AS m FROM item WHERE list_id=? AND deleted=0', [listId])
      const id = newId('i_')
      await upsert(ctx, 'item', {
        id,
        list_id: listId,
        name,
        normalized_name: key,
        qty,
        unit,
        aisle,
        note: noteIn,
        price_cents: draft.priceCents ?? null,
        checked: 0,
        unavailable: 0,
        checked_at: null,
        checked_by: null,
        source_app: draft.sourceApp ?? null,
        source_ref: draft.sourceRef ?? null,
        source_title: draft.sourceTitle ?? null,
        added_by: draft.addedBy ?? null,
        position: (pos?.m ?? -1) + 1,
        created_at: ctx.now(),
      }, { content: true })
      return { item: (await get(id))!, merged: false }
    })
  }

  async function addMany(listId: string, drafts: readonly ItemDraft[], o: AddOptions = {}): Promise<AddResult[]> {
    return db.transaction(async () => {
      const out: AddResult[] = []
      for (const d of drafts) out.push(await add(listId, d, o))
      return out
    })
  }

  /** Edit fields. A new name re-runs the categoriser unless the aisle is given too. */
  async function update(
    id: string,
    patch: Partial<Pick<Item, 'name' | 'qty' | 'unit' | 'aisle' | 'note' | 'priceCents'>>,
  ): Promise<Item | null> {
    const f: Record<string, string | number | null> = {}
    if (patch.name !== undefined) {
      const name = patch.name.trim().replace(/\s+/g, ' ')
      if (!name) return null
      f.name = name
      f.normalized_name = canonicalKey(name)
      if (patch.aisle === undefined) f.aisle = categorise(name, { overrides: await overrides.map() }).aisle as string
    }
    if (patch.qty !== undefined || patch.unit !== undefined) {
      const cur = await db.get('SELECT qty, unit, note FROM item WHERE id=? AND deleted=0', [id])
      if (!cur) return null
      const c = cleanQtyUnit(patch.qty !== undefined ? patch.qty : num(cur.qty), patch.unit !== undefined ? patch.unit : text(cur.unit))
      f.qty = c.qty
      f.unit = c.unit
      if (c.extraNote && patch.note === undefined) f.note = [text(cur.note), c.extraNote].filter(Boolean).join('; ')
    }
    if (patch.aisle !== undefined) f.aisle = patch.aisle
    if (patch.note !== undefined) f.note = patch.note?.trim() || null
    if (patch.priceCents !== undefined) f.price_cents = patch.priceCents
    if (!(await patchRow(ctx, 'item', id, f, { content: true }))) return null
    return get(id)
  }

  /** Move an item to another aisle; `learn` remembers the choice for this name. */
  async function setAisle(id: string, aisle: string, o: { learn?: boolean } = {}): Promise<Item | null> {
    const it = await update(id, { aisle })
    if (it && o.learn !== false) await overrides.set(it.name, aisle)
    return it
  }

  /** Tick or untick. Stamps the state clock (checked_at) used by the merge rules. Ticking clears "not here". */
  async function setChecked(id: string, checked: boolean, by?: string): Promise<Item | null> {
    const ok = await patchRow(ctx, 'item', id, { checked: checked ? 1 : 0, unavailable: 0, checked_at: ctx.now(), checked_by: by ?? null })
    return ok ? get(id) : null
  }

  /** "Not here" at this shop. Unticks the item. */
  async function setUnavailable(id: string, unavailable: boolean, by?: string): Promise<Item | null> {
    const ok = await patchRow(ctx, 'item', id, { unavailable: unavailable ? 1 : 0, checked: 0, checked_at: ctx.now(), checked_by: by ?? null })
    return ok ? get(id) : null
  }

  async function remove(id: string): Promise<boolean> {
    const t = ctx.now()
    const r = await db.run('UPDATE item SET deleted=1, updated_at=?, content_updated_at=? WHERE id=? AND deleted=0', [t, t, id])
    return r.changes > 0
  }

  /**
   * Bring a removed item back (Undo of a removal or a finish). A restore is a content write: it stamps
   * content_updated_at, so it beats the delete on other phones (merge rule 3). False when the row is live or unknown.
   */
  async function restore(id: string): Promise<boolean> {
    const t = ctx.now()
    const r = await db.run('UPDATE item SET deleted=0, updated_at=?, content_updated_at=? WHERE id=? AND deleted=1', [t, t, id])
    return r.changes > 0
  }

  /** Delete every ticked item of a list; returns how many. */
  async function clearChecked(listId: string): Promise<number> {
    const t = ctx.now()
    const r = await db.run('UPDATE item SET deleted=1, updated_at=?, content_updated_at=? WHERE list_id=? AND checked=1 AND deleted=0', [t, t, listId])
    return r.changes
  }

  async function move(id: string, toListId: string): Promise<Item | null> {
    const pos = await db.get<{ m: number | null }>('SELECT MAX(position) AS m FROM item WHERE list_id=? AND deleted=0', [toListId])
    const ok = await patchRow(ctx, 'item', id, { list_id: toListId, position: (pos?.m ?? -1) + 1 }, { content: true })
    return ok ? get(id) : null
  }

  async function reorder(listId: string, ids: string[]): Promise<void> {
    await db.transaction(async () => {
      for (let i = 0; i < ids.length; i++) {
        const t = ctx.now()
        await db.run('UPDATE item SET position=?, updated_at=?, content_updated_at=? WHERE id=? AND list_id=? AND deleted=0', [i, t, t, ids[i], listId])
      }
    })
  }

  return { get, forList, rows, search, add, addMany, update, setAisle, setChecked, setUnavailable, remove, restore, clearChecked, move, reorder }
}
export type ItemRepo = ReturnType<typeof createItemRepo>
