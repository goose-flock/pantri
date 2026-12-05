// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * What the pantry screen does with the stock Pantri already keeps. Each call is one step the UI takes; none adds a
 * second model of stock.
 */
import type { Repos } from '../data/repo'
import type { Item, Stock } from '../data/types'
import { categorise } from '../domain/categorise'
import { buildPantry, isPlace, placeOf, type PantryView, type Place, type PlaceMap } from '../domain/pantry'
import { LOCAL } from '../data/keys'
import { parseQuantityText } from '../domain/parse'
import { formatQty } from '../domain/units'
import { stockKey, type StockStatus } from '../domain/stockPlan'

/** The places picked on this phone (local only), by stock id. */
export async function loadPlaces(repos: Repos): Promise<PlaceMap> {
  const raw = await repos.local.get<Record<string, unknown>>(LOCAL.stockPlaces, {})
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => isPlace(v))) as PlaceMap
}

/** Keeps `place` for this item on this phone; the default for its aisle is not stored. Never touches the stock row. */
async function setPlace(repos: Repos, id: string, place: Place | null, aisle: string): Promise<void> {
  const map = { ...(await loadPlaces(repos)) }
  if (place && place !== placeOf(aisle)) map[id] = place
  else delete map[id]
  await repos.local.set(LOCAL.stockPlaces, map)
}

/** The pantry sorted for the screen: `today` is "YYYY-MM-DD"; "on list" is read from the open lines of `listId`. */
export async function loadPantry(repos: Repos, listId: string, today: string): Promise<PantryView> {
  const open = await repos.items.forList(listId, { includeChecked: false })
  return buildPantry(await repos.stock.all(), new Set(open.map((i) => stockKey(i.name))), today, await loadPlaces(repos))
}

/**
 * "+ List": a running-low row goes onto the list in one step (an open line with the same name is kept, and its amount not doubled).
 * `added` is false when the amount went onto a line that was already there: that line is not Pantri's to take back.
 */
export async function stockToList(repos: Repos, listId: string, stockId: string): Promise<{ item: Item; added: boolean } | null> {
  const s = await repos.stock.get(stockId)
  if (!s) return null
  const r = await repos.items.add(listId, { name: s.name, qty: s.qty, unit: s.unit, aisle: s.aisle, sourceApp: 'stock', sourceRef: s.id }, { combine: 'max' })
  return { item: r.item, added: !r.merged }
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
  /** null = leave the place as it is (the aisle's default for a new item) */
  place: Place | null
  /** "YYYY-MM-DD" or null */
  bestBefore: string | null
}

/**
 * Adds a pantry item, or changes the one with `id`. A name another item has throws 'exists'. The place is kept on this
 * phone only; the item's aisle (and so where it lands on the list) never changes because of it.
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
      const row = await repos.stock.update(id, { name, status: form.status, ...amount, bestBefore: form.bestBefore })
      if (form.place) await setPlace(repos, id, form.place, cur.aisle)
      return row!
    }
    if (await repos.stock.byName(name)) throw new Error('exists')
    const guess = categorise(name, { overrides: await repos.overrides.map() }).aisle as string
    const row = await repos.stock.upsertByName({ name, status: form.status, ...amount, aisle: guess, bestBefore: form.bestBefore })
    if (form.place) await setPlace(repos, row.id, form.place, guess)
    return row
  })
}

/** Removes a pantry item; the returned function puts it back. */
export async function removeStock(repos: Repos, id: string): Promise<(() => Promise<void>) | null> {
  if (!(await repos.stock.remove(id))) return null
  return async () => {
    await repos.stock.restore(id)
  }
}
