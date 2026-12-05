// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Trip, TripTick } from '../data/types'
import { currentEntry, suggestNames } from './suggest'
import { canonicalKey } from './text'

let n = 0
const tick = (name: string): TripTick => ({ itemId: `i${++n}`, key: canonicalKey(name), name, aisle: 'pantry', qty: null, unit: null, at: 1 })
const trip = (finishedAt: number, names: string[]): Pick<Trip, 'finishedAt' | 'ticks'> => ({ finishedAt, ticks: names.map(tick) })

describe('currentEntry', () => {
  it('is the text after the last separator', () => {
    expect(currentEntry('milk, egg')).toEqual({ head: 'milk,', word: 'egg' })
    expect(currentEntry('milk\n  bre')).toEqual({ head: 'milk\n', word: 'bre' })
    expect(currentEntry('bre')).toEqual({ head: '', word: 'bre' })
  })
})

describe('suggestNames', () => {
  const trips = [trip(2, ['Bread', 'Brie']), trip(1, ['Brown rice', 'Milk'])]
  it('needs two characters', () => expect(suggestNames('b', trips)).toEqual([]))
  it('matches the start of a word, newest first', () => {
    expect(suggestNames('br', trips)).toEqual(['Bread', 'Brie', 'Brown rice'])
    expect(suggestNames('ric', trips)).toEqual(['Brown rice'])
  })
  it('skips open items and an exact match', () => {
    expect(suggestNames('br', trips, [canonicalKey('Bread')])).toEqual(['Brie', 'Brown rice'])
    expect(suggestNames('brie', trips)).toEqual([])
  })
})
