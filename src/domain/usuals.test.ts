// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Trip, TripTick } from '../data/types'
import { usualsFromTrips } from './usuals'

let n = 0
const tick = (key: string, over: Partial<TripTick> = {}): TripTick => ({ itemId: `i${++n}`, key, name: key, aisle: 'pantry', qty: null, unit: null, at: 1, ...over })
const trip = (finishedAt: number, ticks: TripTick[]): Pick<Trip, 'finishedAt' | 'ticks'> => ({ finishedAt, ticks })
const keys = (u: { items: { key: string }[] }) => u.items.map((i) => i.key).sort()

describe('usualsFromTrips', () => {
  it('keeps what was ticked in at least 2 of the last 4 trips', () => {
    const u = usualsFromTrips([
      trip(4, [tick('milk'), tick('eggs'), tick('bread'), tick('jam')]),
      trip(3, [tick('milk'), tick('eggs'), tick('bread')]),
      trip(2, [tick('milk'), tick('tahini')]),
      trip(1, [tick('eggs'), tick('bread'), tick('jam')]),
      trip(0, [tick('jam'), tick('tahini'), tick('salt')]), // the fifth trip back is not looked at
    ])
    expect(keys(u)).toEqual(['bread', 'eggs', 'jam', 'milk'])
    expect(u.onList).toEqual([])
  })
  it('the latest purchase wins for name, amount, unit and aisle', () => {
    const u = usualsFromTrips([
      trip(3, [tick('milk', { name: 'Oat milk', qty: 2, unit: 'l', aisle: 'dairy_eggs' }), tick('eggs'), tick('bread')]),
      trip(2, [tick('milk', { name: 'milk', qty: 1, unit: 'l', aisle: 'pantry' }), tick('eggs'), tick('bread')]),
    ])
    expect(u.items.find((i) => i.key === 'milk')).toMatchObject({ name: 'Oat milk', qty: 2, unit: 'l', aisle: 'dairy_eggs' })
  })
  it('does not depend on the order the trips come in', () => {
    const a = trip(3, [tick('milk', { qty: 3 }), tick('eggs'), tick('bread')])
    const b = trip(2, [tick('milk', { qty: 1 }), tick('eggs'), tick('bread')])
    expect(usualsFromTrips([a, b]).items.find((i) => i.key === 'milk')?.qty).toBe(3)
    expect(usualsFromTrips([b, a]).items.find((i) => i.key === 'milk')?.qty).toBe(3)
  })
  it('an item ticked twice in one trip counts once', () => {
    const u = usualsFromTrips([trip(2, [tick('milk'), tick('milk'), tick('eggs'), tick('bread')]), trip(1, [tick('eggs'), tick('bread'), tick('jam')])])
    expect(keys(u)).toEqual([])  // only eggs and bread repeat: two items is no set
  })
  it('fewer than 3 items is no set', () => {
    expect(usualsFromTrips([trip(2, [tick('milk'), tick('eggs')]), trip(1, [tick('milk'), tick('eggs')])])).toEqual({ items: [], onList: [] })
    expect(usualsFromTrips([])).toEqual({ items: [], onList: [] })
  })
  it('a single trip is not a pattern', () => {
    expect(usualsFromTrips([trip(1, [tick('milk'), tick('eggs'), tick('bread')])]).items).toEqual([])
  })
  it('keys already open on the list go to onList, not to items', () => {
    const t = [trip(2, [tick('milk'), tick('eggs'), tick('bread')]), trip(1, [tick('milk'), tick('eggs'), tick('bread')])]
    const u = usualsFromTrips(t, ['milk'])
    expect(keys(u)).toEqual(['bread', 'eggs'])
    expect(u.onList.map((i) => i.key)).toEqual(['milk'])
  })
})
