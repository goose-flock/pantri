// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The list read for the screen: every item of the list (open, Not here, ticked) grouped by aisle in the store's order.
 * Slip (grid.ts) and walk mode (walk/session.ts walkView) both start here. Pure.
 */
import type { Item } from '../../data/types'
import { groupByAisle } from '../../domain/categories'
import type { listView } from '../../service/kitchen'
import { aisleLabel } from './format'

/** What `listView` returns for an existing list. */
export type ListViewData = NonNullable<Awaited<ReturnType<typeof listView>>>
/** The part of it the screens group. */
export interface BlockSource {
  aisleOrder: readonly string[]
  labels: Readonly<Record<string, string>>
  open: ReadonlyArray<{ aisle: string; items: readonly Item[] }>
  unavailable: readonly Item[]
  done: readonly Item[]
}

/** open = still to get, done = ticked, missing = Not here. */
export type RowState = 'open' | 'done' | 'missing'

export interface BlockRow {
  item: Item
  state: RowState
}

export interface AisleBlock {
  aisle: string
  /** the store's own label, else the default one */
  label: string
  /** open and Not here rows and ticked rows, in the list's own order; Not here and ticked rows stay in place */
  rows: BlockRow[]
  /** items still to get in this aisle (not ticked, not Not here) */
  open: number
  /** 1-based place among the aisles that have items on this list, in store order */
  position: number
  /** how many aisles have items on this list */
  total: number
}

const byListOrder = (a: Item, b: Item): number => a.position - b.position || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)

export function aisleBlocks(view: BlockSource): AisleBlock[] {
  const state = new Map<string, RowState>()
  const all: Item[] = []
  for (const g of view.open) for (const i of g.items) { state.set(i.id, 'open'); all.push(i) }
  for (const i of view.unavailable) { state.set(i.id, 'missing'); all.push(i) }
  for (const i of view.done) { state.set(i.id, 'done'); all.push(i) }
  all.sort(byListOrder)
  const groups = groupByAisle(all, view.aisleOrder)
  return groups.map((g, idx) => {
    const rows = g.items.map((item): BlockRow => ({ item, state: state.get(item.id) ?? 'open' }))
    return {
      aisle: g.aisle,
      label: aisleLabel(g.aisle, view.labels),
      rows,
      open: rows.filter((r) => r.state === 'open').length,
      position: idx + 1,
      total: groups.length,
    }
  })
}

/** Items still to get, over the whole list. */
export const openCount = (blocks: readonly AisleBlock[]): number => blocks.reduce((n, b) => n + b.open, 0)
export const doneCount = (blocks: readonly AisleBlock[]): number => blocks.reduce((n, b) => n + b.rows.filter((r) => r.state === 'done').length, 0)
export const itemCount = (blocks: readonly AisleBlock[]): number => blocks.reduce((n, b) => n + b.rows.length, 0)
