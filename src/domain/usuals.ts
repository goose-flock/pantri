// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The learned "Usual" staples set: what you buy most weeks, computed from the local trip log and never stored as a
 * template. Pure.
 */
import type { Trip } from '../data/types'

export const USUAL_TRIPS = 4
export const USUAL_MIN_TRIPS = 2
export const USUAL_MIN_ITEMS = 3

export interface UsualItem {
  key: string
  name: string
  qty: number | null
  unit: string | null
  aisle: string
}

export interface Usuals {
  /** the ones the list does not have open: what the sheet pre-checks and the pill counts */
  items: UsualItem[]
  /** usual items already open on the list (`ON THE LIST`, not pre-checked) */
  onList: UsualItem[]
}

const NONE: Usuals = { items: [], onList: [] }

/**
 * Over the last 4 trips of the list (walk or not), every item key ticked in at least 2 of them, with the name, amount, unit
 * and aisle of its latest purchase. Keys open on the list go to `onList`. A set with fewer than 3 items in all is empty.
 */
export function usualsFromTrips(trips: readonly Pick<Trip, 'finishedAt' | 'ticks'>[], openKeys: Iterable<string> = []): Usuals {
  const recent = [...trips].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, USUAL_TRIPS)
  const open = new Set(openKeys)
  const seen = new Map<string, { count: number; latest: UsualItem; at: number }>()
  for (const t of recent) {
    const inTrip = new Map<string, { tick: Trip['ticks'][number] }>()
    for (const tick of t.ticks) {
      const cur = inTrip.get(tick.key)
      if (!cur || tick.at >= cur.tick.at) inTrip.set(tick.key, { tick })
    }
    for (const [key, { tick }] of inTrip) {
      const s = seen.get(key)
      if (!s) seen.set(key, { count: 1, latest: { key, name: tick.name, qty: tick.qty, unit: tick.unit, aisle: tick.aisle }, at: t.finishedAt })
      else {
        s.count++
        // `recent` is newest first: the first sighting is the latest purchase.
      }
    }
  }
  const usual = [...seen.values()].filter((s) => s.count >= USUAL_MIN_TRIPS).map((s) => s.latest)
  if (usual.length < USUAL_MIN_ITEMS) return NONE
  return { items: usual.filter((u) => !open.has(u.key)), onList: usual.filter((u) => open.has(u.key)) }
}
