// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Trip, TripTick } from '../data/types'
import { DEFAULT_AISLE_ORDER } from './categories'
import { isCleanWalk, orderDiff, orderDiffSpan, proposeWalkOrder, walkedAisles } from './walkOrder'

const MIN = 60_000
const T0 = 1_700_000_000_000
const tick = (aisle: string, atMin: number, i = 0): TripTick => ({ itemId: `i${aisle}${atMin}${i}`, key: `${aisle}${i}`, name: `${aisle} ${i}`, aisle, qty: null, unit: null, at: T0 + atMin * MIN })
const walk = (over: Partial<Trip> = {}, ticks: TripTick[] = []): Pick<Trip, 'walk' | 'ticks' | 'openAtStart'> => ({ walk: true, openAtStart: ticks.length, ticks, ...over })

/** A normal 40-minute walk through six aisles, in the given order, a few minutes apart. */
const normal = (aisles: string[]): TripTick[] => aisles.flatMap((a, k) => [tick(a, k * 7, 0), tick(a, k * 7 + 1, 1)])

describe('isCleanWalk', () => {
  it('accepts a normal 40-minute walk', () => {
    expect(isCleanWalk(walk({}, normal(['produce', 'dairy_eggs', 'frozen', 'pantry', 'household', 'beverages'])))).toBe(true)
  })
  it('rejects a trip with no walk session', () => {
    expect(isCleanWalk(walk({ walk: false }, normal(['produce', 'dairy_eggs', 'frozen', 'pantry'])))).toBe(false)
  })
  it('rejects fewer than 3 ticks and fewer than 3 aisles', () => {
    expect(isCleanWalk(walk({}, [tick('produce', 0), tick('pantry', 10)]))).toBe(false)
    expect(isCleanWalk(walk({}, [tick('produce', 0, 0), tick('produce', 5, 1), tick('pantry', 12), tick('pantry', 15, 1)]))).toBe(false)
  })
  it('rejects a spread under 5 minutes', () => {
    expect(isCleanWalk(walk({}, [tick('produce', 0), tick('dairy_eggs', 2), tick('frozen', 4.9)]))).toBe(false)
    expect(isCleanWalk(walk({}, [tick('produce', 0), tick('dairy_eggs', 2), tick('frozen', 5)]))).toBe(true)
  })
  it('rejects a walk that ticked fewer than half the list', () => {
    expect(isCleanWalk(walk({ openAtStart: 20 }, normal(['produce', 'dairy_eggs', 'frozen'])))).toBe(false)
    expect(isCleanWalk(walk({ openAtStart: 6 }, normal(['produce', 'dairy_eggs', 'frozen'])))).toBe(true)
  })
  it('rejects batch ticking: more than half the ticks inside one 60 second window', () => {
    const batch = [...[0, 0.2, 0.4, 0.6].map((m, i) => tick('produce', m, i)), tick('pantry', 6), tick('frozen', 9), tick('dairy_eggs', 12)]
    expect(isCleanWalk(walk({}, batch))).toBe(false)
    // exactly half inside a minute is still fine
    const half = [tick('produce', 0, 0), tick('produce', 0.5, 1), tick('pantry', 6), tick('frozen', 9)]
    expect(isCleanWalk(walk({}, half))).toBe(true)
  })
})

describe('walkedAisles', () => {
  it('ranks aisles by the median tick time', () => {
    expect(walkedAisles({ ticks: [tick('pantry', 10), tick('produce', 1), tick('produce', 30), tick('produce', 2), tick('frozen', 5)] })).toEqual(['produce', 'frozen', 'pantry'])
  })
})

const order = (...first: string[]): string[] => [...first, ...DEFAULT_AISLE_ORDER.filter((a) => !first.includes(a))]

describe('proposeWalkOrder', () => {
  const current = [...DEFAULT_AISLE_ORDER] as string[]
  // default: produce, bakery, deli, meat_seafood, dairy_eggs, frozen, pantry, spices_sauces, baking, snacks, beverages, household, ...

  it('needs at least two walks', () => {
    expect(proposeWalkOrder([{ ticks: normal(['produce', 'pantry', 'frozen']) }], current)).toBeNull()
    expect(proposeWalkOrder([], current)).toBeNull()
  })
  it('two agreeing walks give the order', () => {
    const w = { ticks: normal(['produce', 'pantry', 'household', 'frozen']) }
    const next = proposeWalkOrder([w, w], current)!
    expect(next.indexOf('household')).toBeLessThan(next.indexOf('frozen'))
    expect(next.filter((a) => ['produce', 'pantry', 'household', 'frozen'].includes(a))).toEqual(['produce', 'pantry', 'household', 'frozen'])
  })
  it('puts the walked aisles into the slots those aisles hold and leaves the rest where they are', () => {
    const w = { ticks: normal(['produce', 'pantry', 'household', 'frozen']) }
    const next = proposeWalkOrder([w, w], current)!
    // slots of produce, frozen, pantry, household were 0, 5, 6, 11
    expect(next[0]).toBe('produce')
    expect(next[5]).toBe('pantry')
    expect(next[6]).toBe('household')
    expect(next[11]).toBe('frozen')
    for (const i of [1, 2, 3, 4, 7, 8, 9, 10, 12, 13]) expect(next[i]).toBe(current[i])
    expect(next).toHaveLength(current.length)
  })
  it('two disagreeing walks give the mean-rank order', () => {
    const a = { ticks: normal(['household', 'frozen', 'pantry']) }
    const b = { ticks: normal(['household', 'pantry', 'frozen']) }
    // ranks: household 0 and 0 -> 0; frozen 1 and 2 -> 1.5; pantry 2 and 1 -> 1.5 (a tie: the current order keeps frozen first)
    const next = proposeWalkOrder([a, b], current)!
    expect([5, 6, 11].map((s) => next[s])).toEqual(['household', 'frozen', 'pantry'])
  })
  it('ties keep the current order', () => {
    const a = { ticks: normal(['pantry', 'frozen']) }
    const b = { ticks: normal(['frozen', 'pantry']) }
    // both aisles score 0.5 in both walks: nothing changes
    expect(proposeWalkOrder([a, b], current)).toBeNull()
  })
  it('keeps other last', () => {
    const w = { ticks: normal(['other', 'produce', 'pantry', 'frozen']) }
    const next = proposeWalkOrder([w, w], current)!
    expect(next[next.length - 1]).toBe('other')
    expect(next.filter((a) => a === 'other')).toHaveLength(1)
  })
  it('is null when the result equals the current order', () => {
    const w = { ticks: normal(['produce', 'frozen', 'pantry', 'household']) }
    expect(proposeWalkOrder([w, w], current)).toBeNull()
  })
  it('is null when the result equals a declined order', () => {
    const w = { ticks: normal(['produce', 'pantry', 'household', 'frozen']) }
    const next = proposeWalkOrder([w, w], current)!
    expect(proposeWalkOrder([w, w], current, [next])).toBeNull()
    expect(proposeWalkOrder([w, w], current, [order('produce')])).toEqual(next)
  })
  it('uses at most 3 walks, newest first', () => {
    const newest = { ticks: normal(['pantry', 'frozen', 'household']) }
    const old = { ticks: normal(['household', 'frozen', 'pantry']) }
    // the fourth walk is ignored: three agreeing walks decide
    const next = proposeWalkOrder([newest, newest, newest, old, old, old], current)!
    expect([5, 6, 11].map((s) => next[s])).toEqual(['pantry', 'frozen', 'household'])
  })
})

describe('orderDiff and orderDiffSpan', () => {
  const was = [...order('produce', 'bakery', 'deli', 'meat_seafood', 'dairy_eggs', 'pantry', 'frozen', 'household')]
  const now = [...order('produce', 'bakery', 'deli', 'meat_seafood', 'dairy_eggs', 'pantry', 'household', 'frozen')]
  it('trims the common prefix and suffix', () => {
    const d = orderDiff(was, now)
    expect(d.prefix).toBe(6)
    expect(d.was).toEqual(['frozen', 'household'])
    expect(d.now).toEqual(['household', 'frozen'])
  })
  it('draws one aisle of context and counts the unchanged ones before it: WAS +4 Pantry -> Frozen -> Household', () => {
    const s = orderDiffSpan(was, now)
    expect(s.skip).toBe(5)
    expect(s.was).toEqual(['pantry', 'frozen', 'household'])
    expect(s.now).toEqual(['pantry', 'household', 'frozen'])
  })
  it('a change at the very start has no context aisle', () => {
    const s = orderDiffSpan(['a', 'b', 'c'], ['b', 'a', 'c'])
    expect(s).toEqual({ skip: 0, was: ['a', 'b'], now: ['b', 'a'] })
  })
  it('equal orders have an empty span', () => {
    expect(orderDiffSpan(['a', 'b'], ['a', 'b'])).toEqual({ skip: 1, was: ['b'], now: ['b'] })
    expect(orderDiff(['a', 'b'], ['a', 'b'])).toEqual({ prefix: 2, was: [], now: [] })
  })
})
