// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Repos } from '../../data/repo'
import { labelFor } from '../../domain/export'
import { isCleanWalk, MAX_WALKS, orderDiff, orderDiffSpan, proposeWalkOrder } from '../../domain/walkOrder'

/** The walk-order offer shown on the Shop done screen. */
export interface WalkOrderProposal {
  storeId: string
  storeName: string
  /** the proposed aisle order */
  order: string[]
  /** where `order` differs from the store's current order: `skip` unchanged aisles, then the two differing middles (aisle keys; one aisle of context first) */
  span: { skip: number; was: string[]; now: string[] }
  walksUsed: number
  /** "You walked <store> differently: <first> before <before>." (aisle names as the shopper reads them) */
  sentence: { first: string; before: string }
}

/**
 * Looks at the finished trip and the store's earlier clean walks. null = nothing to offer (the caller then goes back to the List):
 * the trip has no store, was already answered, was not a clean walk, is not the newest clean walk at its store, fewer than
 * two clean walks agree on a change, or the change is the current order or one the shopper already declined.
 */
export async function walkOrderProposal(repos: Repos, tripId: string): Promise<WalkOrderProposal | null> {
  const trip = await repos.trips.get(tripId)
  if (!trip || !trip.storeId || trip.decision !== null || !isCleanWalk(trip)) return null
  const store = await repos.stores.get(trip.storeId)
  if (!store) return null

  const trips = await repos.trips.forStore(trip.storeId, 20)
  const clean = trips.filter(isCleanWalk)
  if (clean[0]?.id !== trip.id) return null

  const order = await repos.stores.aisleOrder(store.id)
  // The same proposal is not offered again: replay the offer of every walk that was answered "keep my old order".
  const declined: string[][] = []
  clean.forEach((t, i) => {
    if (t.decision !== 'kept') return
    const then = proposeWalkOrder(clean.slice(i, i + MAX_WALKS), order)
    if (then) declined.push(then)
  })
  const walks = clean.slice(0, MAX_WALKS)
  const next = proposeWalkOrder(walks, order, declined)
  if (!next) return null

  const labels = await repos.stores.labels(store.id)
  const d = orderDiff(order, next)
  return {
    storeId: store.id,
    storeName: store.name,
    order: next,
    span: orderDiffSpan(order, next),
    walksUsed: walks.length,
    sentence: { first: labelFor(d.now[0] ?? next[0], labels), before: labelFor(d.was[0] ?? order[0], labels) },
  }
}
