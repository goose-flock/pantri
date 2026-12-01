// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Pantry stock rules. Pure.
 *
 * Stock status:
 *   have  - it is in the cupboard (qty = on hand, or unknown)
 *   soon  - in the cupboard but should be used soon (still counts as "have")
 *   need  - out; should be on the shopping list (qty = amount wanted, optional)
 */
import { tokens } from './text'
import { addQty, convert, subtractQty, type Qty } from './units'

export type StockStatus = 'have' | 'soon' | 'need'
export const STOCK_STATUSES: readonly StockStatus[] = ['have', 'soon', 'need']

export interface Ingredient {
  name: string
  qty: number | null
  unit: string | null
  note?: string | null
  optional?: boolean
  aisle?: string
}

export interface StockLine {
  id: string
  name: string
  status: StockStatus
  qty: number | null
  unit: string | null
}

export type PlanAction = 'add' | 'reduced' | 'covered' | 'uncertain'

export interface PlanLine {
  ingredient: Ingredient
  action: PlanAction
  /** What to put on the list; null when covered. */
  buy: Qty | null
  stockId?: string
  /** True when the covering stock is marked "use soon". */
  usesSoon?: boolean
  reason: string
}

export interface StockPlan {
  lines: PlanLine[]
  /** Ingredients to add to the list, quantities already reduced by stock. */
  toBuy: Ingredient[]
  covered: Ingredient[]
  /** Stock ids a recipe is about to use that were marked "use soon". */
  usesSoon: string[]
}

/** Words that describe an ingredient without changing what it is. */
const DESCRIPTORS = new Set([
  'fresh', 'large', 'small', 'medium', 'ripe', 'organic', 'whole', 'boneless', 'skinless', 'chopped', 'diced',
  'minced', 'sliced', 'grated', 'peeled', 'free', 'range', 'extra', 'virgin', 'unsalted', 'salted', 'good', 'quality',
])

/** Identity used to match a recipe ingredient to a stock row. */
export function matchKey(name: string): string {
  const t = tokens(name).filter((w) => !DESCRIPTORS.has(w))
  return (t.length ? t : tokens(name)).join(' ')
}

/**
 * THE identity of a stock row: recipe matching, trip restocking, needs-to-list
 * and the stock table's unique normalized_name all use it, so "fresh basil"
 * bought on a trip updates the same row the recipe matcher finds for "basil".
 * A name with no letters or digits (an emoji) falls back to its trimmed text.
 */
export function stockKey(name: string): string {
  return matchKey(name) || name.trim().toLowerCase()
}

/**
 * The subtract-from-list rule. For each ingredient, find the stock row with the
 * same matchKey and take what is on hand off the amount needed. Stock is
 * consumed as it is used, so two lines for onions in one recipe do not both
 * claim the same single onion.
 *
 *  - no stock row, or status need  -> add in full
 *  - have/soon, amount unknown     -> covered ("you have some")
 *  - have/soon, units comparable   -> add only the shortfall, or covered
 *  - have/soon, units not comparable (500 g needed, 2 cans on hand) -> add in
 *    full and flag "uncertain": never hide an ingredient we cannot prove we have
 *  - ingredient with no amount     -> covered when in stock
 */
export function planFromStock(ingredients: readonly Ingredient[], stock: readonly StockLine[]): StockPlan {
  const byKey = new Map<string, StockLine & { left: number | null }>()
  for (const s of stock) {
    const k = stockKey(s.name)
    if (!k || byKey.has(k)) continue
    byKey.set(k, { ...s, left: s.qty })
  }
  const lines: PlanLine[] = []
  const usesSoon = new Set<string>()

  for (const ing of ingredients) {
    const need: Qty = { qty: ing.qty, unit: ing.unit }
    const s = byKey.get(stockKey(ing.name))
    if (!s) {
      lines.push({ ingredient: ing, action: 'add', buy: need, reason: 'not in stock' })
      continue
    }
    if (s.status === 'need') {
      lines.push({ ingredient: ing, action: 'add', buy: need, stockId: s.id, reason: 'marked need' })
      continue
    }
    const soon = s.status === 'soon'
    const cover = (reason: string): void => {
      lines.push({ ingredient: ing, action: 'covered', buy: null, stockId: s.id, usesSoon: soon, reason })
      if (soon) usesSoon.add(s.id)
    }
    if (s.left != null && s.left <= 0) {
      // Used up (by an earlier line of this recipe, or counted at 0): not in stock.
      lines.push({ ingredient: ing, action: 'add', buy: need, stockId: s.id, reason: 'none left in stock' })
      continue
    }
    if (ing.qty == null) {
      cover('in stock')
      continue
    }
    if (s.left == null) {
      cover('in stock, amount unknown')
      continue
    }
    const r = subtractQty(need, { qty: s.left, unit: s.unit })
    if (!r) {
      lines.push({ ingredient: ing, action: 'uncertain', buy: need, stockId: s.id, reason: 'units differ from stock, check the cupboard' })
      continue
    }
    // Consume what this ingredient used, in the stock row's own unit.
    const haveInNeed = convert(s.left, s.unit, ing.unit)
    if (haveInNeed != null) s.left = convert(Math.max(0, haveInNeed - ing.qty), ing.unit, s.unit) ?? s.left
    if (r.remaining.qty === 0) cover('fully in stock')
    else {
      lines.push({ ingredient: ing, action: 'reduced', buy: r.remaining, stockId: s.id, usesSoon: soon, reason: 'partly in stock' })
      if (soon) usesSoon.add(s.id)
    }
  }

  const toBuy: Ingredient[] = []
  const covered: Ingredient[] = []
  for (const l of lines) {
    if (l.action === 'covered') covered.push(l.ingredient)
    else if (l.buy) toBuy.push({ ...l.ingredient, qty: l.buy.qty, unit: l.buy.unit })
  }
  return { lines, toBuy, covered, usesSoon: [...usesSoon] }
}

export interface BoughtItem {
  name: string
  qty: number | null
  unit: string | null
  aisle: string
}

export interface StockUpsert {
  /** Existing stock id, if any. */
  id?: string
  name: string
  status: 'have'
  qty: number | null
  unit: string | null
  aisle: string
}

/**
 * Trip finished: what got bought goes into stock as "have". Existing have/soon
 * rows add the bought amount; a row that was "need" restarts from the bought
 * amount (nothing was on hand). Lines whose units cannot be added keep the old
 * stock amount rather than guessing.
 */
export function planStockAfterTrip(bought: readonly BoughtItem[], stock: readonly StockLine[]): StockUpsert[] {
  const byKey = new Map<string, StockLine>()
  for (const s of stock) byKey.set(stockKey(s.name), s)
  const out = new Map<string, StockUpsert>()
  for (const b of bought) {
    const k = stockKey(b.name)
    if (!k) continue
    const prior = out.get(k)
    const cur = byKey.get(k)
    let qty: number | null = b.qty
    let unit: string | null = b.unit
    if (prior) {
      const sum = addQty({ qty: prior.qty, unit: prior.unit }, { qty: b.qty, unit: b.unit })
      qty = sum ? sum.qty : prior.qty
      unit = sum ? sum.unit : prior.unit
    } else if (cur && cur.status !== 'need' && cur.qty != null) {
      const sum = addQty({ qty: cur.qty, unit: cur.unit }, { qty: b.qty, unit: b.unit })
      qty = sum ? sum.qty : cur.qty
      unit = sum ? sum.unit : cur.unit
    }
    out.set(k, { id: prior?.id ?? cur?.id, name: prior?.name ?? cur?.name ?? b.name, status: 'have', qty, unit, aisle: prior?.aisle ?? b.aisle })
  }
  return [...out.values()]
}

export interface NeedDraft {
  stockId: string
  name: string
  qty: number | null
  unit: string | null
  aisle: string
}

/** Stock marked "need" that is not already an open line on the list. */
export function planNeedsToList(
  stock: ReadonlyArray<StockLine & { aisle: string }>,
  openListNames: readonly string[],
): NeedDraft[] {
  const onList = new Set(openListNames.map(stockKey))
  return stock
    .filter((s) => s.status === 'need' && !onList.has(stockKey(s.name)))
    .map((s) => ({ stockId: s.id, name: s.name, qty: s.qty, unit: s.unit, aisle: s.aisle }))
}
