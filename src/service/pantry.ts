// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * What the pantry screen does with the stock Pantri already keeps. Each call is one step the UI takes; none adds a
 * second model of stock.
 */
import type { Repos } from '../data/repo'
import type { Item, Stock } from '../data/types'
import { categorise } from '../domain/categorise'
import { buildPantry, placeOf, PLACE_AISLE, type PantryView, type Place } from '../domain/pantry'
import { parseQuantityText } from '../domain/parse'
import { formatQty } from '../domain/units'
import { stockKey, type StockStatus } from '../domain/stockPlan'

/** The pantry sorted for the screen: `today` is "YYYY-MM-DD"; "on list" is read from the open lines of `listId`. */
export async function loadPantry(repos: Repos, listId: string, today: string): Promise<PantryView> {
  const open = await repos.items.forList(listId, { includeChecked: false })
  return buildPantry(await repos.stock.all(), new Set(open.map((i) => stockKey(i.name))), today)
}

/** "+ List": a running-low row goes onto the list in one step (an open line with the same name is kept, not doubled). */
export async function stockToList(repos: Repos, listId: string, stockId: string): Promise<Item | null> {
  const s = await repos.stock.get(stockId)
  if (!s) return null
  const r = await repos.items.add(listId, { name: s.name, qty: s.qty, unit: s.unit, aisle: s.aisle, sourceApp: 'stock', sourceRef: s.id })
  return r.item
}

/** The amount as the form shows it: "500 g", "6", "". */
export function amountText(s: Pick<Stock, 'qty' | 'unit'>): string {
  return s.qty == null ? '' : formatQty({ qty: s.qty, unit: s.unit })
}

export interface StockForm {
  name: string
  /** "2 kg", "6", "" */
  amount: string
  status: StockStatus
  /** null = leave the place as it is (or guess it from the name for a new item) */
  place: Place | null
  /** "YYYY-MM-DD" or null */
  bestBefore: string | null
}

/**
 * Adds a pantry item, or changes the one with `id`. A name another item has throws 'exists'. A place that differs from
 * where the aisle puts the item moves its aisle to that place's usual aisle.
 */
export async function saveStock(repos: Repos, form: StockForm, id: string | null): Promise<Stock> {
  const name = form.name.trim().replace(/\s+/g, ' ')
  if (!name) throw new Error('empty')
  const q = form.amount.trim() ? parseQuantityText(form.amount) : null
  const amount = q ? { qty: q.qty, unit: q.unit } : { qty: null, unit: null }
  return repos.db.transaction(async () => {
    if (id) {
      const cur = await repos.stock.get(id)
      if (!cur) throw new Error('gone')
      const aisle = form.place && form.place !== placeOf(cur.aisle) ? PLACE_AISLE[form.place] : undefined
      const row = await repos.stock.update(id, { name, status: form.status, ...amount, bestBefore: form.bestBefore, ...(aisle ? { aisle } : {}) })
      return row!
    }
    if (await repos.stock.byName(name)) throw new Error('exists')
    const guess = categorise(name, { overrides: await repos.overrides.map() }).aisle as string
    const aisle = form.place && form.place !== placeOf(guess) ? PLACE_AISLE[form.place] : guess
    return repos.stock.upsertByName({ name, status: form.status, ...amount, aisle, bestBefore: form.bestBefore })
  })
}

/** Removes a pantry item; the returned function puts it back. */
export async function removeStock(repos: Repos, id: string): Promise<(() => Promise<void>) | null> {
  if (!(await repos.stock.remove(id))) return null
  return async () => {
    await repos.stock.restore(id)
  }
}
