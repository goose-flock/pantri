// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANTRI_AISLES, type PantriAddItemsInput } from '@goose/flock-events'
import { AISLES } from './categories'
import { toIngredients } from './handoff'

const input = (items: PantriAddItemsInput['items']): PantriAddItemsInput => ({ listId: null, items, subtractStock: false })

describe('toIngredients', () => {
  it('trims names and keeps plain counts as null units', () => {
    const r = toIngredients(input([{ name: '  eggs ', qty: 4, unit: null }, { name: 'black pepper', qty: null, unit: null }]))
    expect(r[0]).toMatchObject({ name: 'eggs', qty: 4, unit: null })
    expect(r[1]).toMatchObject({ name: 'black pepper', qty: null, unit: null })
  })
  it('maps unit aliases', () => {
    expect(toIngredients(input([{ name: 'milk', qty: 2, unit: 'Litres' }]))[0].unit).toBe('l')
    expect(toIngredients(input([{ name: 'spaghetti', qty: 400, unit: 'g' }]))[0]).toMatchObject({ qty: 400, unit: 'g' })
  })
  it('keeps a named unit that only combines with itself', () => {
    expect(toIngredients(input([{ name: 'pecorino', qty: 1, unit: 'pinch' }]))[0]).toMatchObject({ qty: 1, unit: 'pinch' })
  })
  it('keeps an unknown unit as text in the note and drops the amount', () => {
    const r = toIngredients(input([{ name: 'thyme', qty: 3, unit: 'sprinkles', note: 'fresh' }]))[0]
    expect(r).toMatchObject({ qty: null, unit: null, note: '3 sprinkles; fresh' })
  })
  it('keeps optional and the given aisle', () => {
    const r = toIngredients(input([{ name: 'parsley', qty: 1, unit: 'bunch', optional: true, aisle: 'produce' }]))[0]
    expect(r.optional).toBe(true)
    expect(r.aisle).toBe('produce')
  })
  it('leaves optional and aisle off when not given', () => {
    const r = toIngredients(input([{ name: 'rice', qty: 1, unit: 'kg' }]))[0]
    expect('optional' in r).toBe(false)
    expect(r.aisle).toBeUndefined()
  })
})

describe('aisles', () => {
  it("Pantri's AISLES equal the kit's PANTRI_AISLES", () => {
    expect([...AISLES]).toEqual([...PANTRI_AISLES])
  })
})
