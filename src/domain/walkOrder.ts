// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Learning a store's aisle order from how the shopper walks it. Pure: trips in, an order out.
 * The order only ever changes through the Shop done screen's "Save this order?" card.
 */
import type { Trip } from '../data/types'

const MIN = 60_000
export const CLEAN_MIN_TICKS = 3
export const CLEAN_MIN_AISLES = 3
export const CLEAN_MIN_SPREAD_MS = 5 * MIN
export const BATCH_WINDOW_MS = 60_000
/** The most clean walks one proposal looks at. */
export const MAX_WALKS = 3

/**
 * A walk that says something about the store's layout: a walk session ran; at least 3 ticks in at least 3 aisles; at least 5
 * minutes between the first and the last tick; ticks of at least half the list at the start; and no 60 second window
 * holds more than half the ticks (batch-ticking at the till or at home is never clean).
 */
export function isCleanWalk(trip: Pick<Trip, 'walk' | 'ticks' | 'openAtStart'>): boolean {
  if (!trip.walk) return false
  const ticks = trip.ticks
  if (ticks.length < CLEAN_MIN_TICKS) return false
  if (new Set(ticks.map((t) => t.aisle)).size < CLEAN_MIN_AISLES) return false
  const times = ticks.map((t) => t.at).sort((a, b) => a - b)
  if (times[times.length - 1] - times[0] < CLEAN_MIN_SPREAD_MS) return false
  if (ticks.length * 2 < trip.openAtStart) return false
  let hi = 0
  for (let lo = 0; lo < times.length; lo++) {
    while (hi < times.length && times[hi] - times[lo] <= BATCH_WINDOW_MS) hi++
    if ((hi - lo) * 2 > times.length) return false
  }
  return true
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** The aisles of one walk, in the order they were walked: ranked by the median tick time of each aisle. */
export function walkedAisles(trip: Pick<Trip, 'ticks'>): string[] {
  const by = new Map<string, number[]>()
  for (const t of trip.ticks) by.set(t.aisle, [...(by.get(t.aisle) ?? []), t.at])
  return [...by.entries()]
    .map(([aisle, ats]) => ({ aisle, at: median(ats) }))
    .sort((a, b) => a.at - b.at || a.aisle.localeCompare(b.aisle))
    .map((x) => x.aisle)
}

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * `walks` are clean walks at one store, newest first (the caller makes sure the newest is the trip just finished); at most
 * 3 are used and at least 2 are needed. Each walk ranks its ticked aisles by median tick time; an aisle's score is its mean
 * rank over the walks that ticked it. The ticked aisles are sorted by score (ties keep the current order) and put into the
 * slots those aisles hold in `order`; untouched aisles keep their place and `other` stays last. null when the result equals
 * `order` or any order in `declined`.
 */
export function proposeWalkOrder(walks: readonly Pick<Trip, 'ticks'>[], order: readonly string[], declined: readonly (readonly string[])[] = []): string[] | null {
  const used = walks.slice(0, MAX_WALKS)
  if (used.length < 2) return null
  const sums = new Map<string, { sum: number; n: number }>()
  for (const w of used) {
    walkedAisles(w)
      .filter((a) => a !== 'other')
      .forEach((aisle, rank) => {
        const s = sums.get(aisle) ?? { sum: 0, n: 0 }
        s.sum += rank
        s.n += 1
        sums.set(aisle, s)
      })
  }
  const slots: number[] = []
  order.forEach((a, i) => {
    if (sums.has(a)) slots.push(i)
  })
  const ranked = slots
    .map((i) => ({ aisle: order[i], score: sums.get(order[i])!.sum / sums.get(order[i])!.n, at: i }))
    .sort((a, b) => a.score - b.score || a.at - b.at)
  const next = [...order]
  slots.forEach((slot, k) => {
    next[slot] = ranked[k].aisle
  })
  // `other` stays last whatever happened.
  const tail = next.filter((a) => a !== 'other')
  if (order.includes('other')) tail.push('other')
  if (same(tail, order) || declined.some((d) => same(tail, d))) return null
  return tail
}

export interface OrderDiff {
  /** unchanged aisles before the changed span */
  prefix: number
  /** the differing middle of the old and of the new order, common prefix and suffix trimmed */
  was: string[]
  now: string[]
}

/** Common prefix and suffix trimmed; what is left in the middle is what changed. */
export function orderDiff(was: readonly string[], now: readonly string[]): OrderDiff {
  let p = 0
  while (p < was.length && p < now.length && was[p] === now[p]) p++
  let s = 0
  while (s < was.length - p && s < now.length - p && was[was.length - 1 - s] === now[now.length - 1 - s]) s++
  return { prefix: p, was: was.slice(p, was.length - s), now: now.slice(p, now.length - s) }
}

/**
 * What the Shop done card draws: `WAS +4 Pantry → Frozen → Household` over `NOW +4 Pantry → Household → Frozen`.
 * The span starts one aisle before the first change (an anchor, so the line says where the change sits), and `skip` counts
 * the unchanged aisles before that anchor.
 */
export function orderDiffSpan(was: readonly string[], now: readonly string[]): { skip: number; was: string[]; now: string[] } {
  const d = orderDiff(was, now)
  const anchor = d.prefix > 0 ? 1 : 0
  return {
    skip: d.prefix - anchor,
    was: [...was.slice(d.prefix - anchor, d.prefix), ...d.was],
    now: [...now.slice(d.prefix - anchor, d.prefix), ...d.now],
  }
}
