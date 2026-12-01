// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The words of the Shop done screen. Pure. */
import type { Trip } from '../../data/types'

/** Minutes of a walk, rounded down: `finished_at − started_at`. null for a shop that was not a walk. */
export function walkMinutes(trip: Pick<Trip, 'walk' | 'startedAt' | 'finishedAt'>): number | null {
  if (!trip.walk) return null
  return Math.max(0, Math.floor((trip.finishedAt - trip.startedAt) / 60_000))
}

/**
 * "Basmati rice was not here. It stays on the list for next time." / "2 items were not here. They stay on the list for next
 * time." / removed: "... was not here and came off the list." null when nothing was not here.
 */
export function notHereSentence(names: readonly string[], removed: boolean): string | null {
  if (!names.length) return null
  const subject = names.length === 1 ? names[0] : `${names.length} items`
  const verb = names.length === 1 ? 'was' : 'were'
  if (removed) return `${subject} ${verb} not here and came off the list.`
  return `${subject} ${verb} not here. ${names.length === 1 ? 'It stays' : 'They stay'} on the list for next time.`
}

/** "From this walk and your last 2 shops here. Your order only changes if you say yes." */
export function footnote(walksUsed: number): string {
  const before = Math.max(0, walksUsed - 1)
  const from = before === 1 ? 'From this walk and your last shop here.' : `From this walk and your last ${before} shops here.`
  return `${from} Your order only changes if you say yes.`
}

/** "You walked Corner Market differently: Household before Frozen. Save this order?" */
export function walkSentence(storeName: string, first: string, before: string): string {
  return `You walked ${storeName} differently: ${first} before ${before}. Save this order?`
}

/** The slab's undo line: "Shop finished · 14 cleared". */
export const finishedLine = (cleared: number): string => `Shop finished · ${cleared} cleared`
