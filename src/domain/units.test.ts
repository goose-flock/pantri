// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { addQty, compatible, convert, formatQty, parseUnit, subtractQty, tidy, unitFamily } from './units'
import { canonicalKey, normalizeName, stem } from './text'
import { aisleFromLabel, aislePosition, completeAisleOrder, groupByAisle, DEFAULT_AISLE_ORDER, AISLES, AISLE_LABELS, V1_CATEGORY_MAP } from './categories'

describe('units', () => {
  it('parses aliases and count words', () => {
    expect(parseUnit('KG')).toBe('kg')
    expect(parseUnit('litres')).toBe('l')
    expect(parseUnit('tbsp.')).toBe('tbsp')
    expect(parseUnit('pcs')).toBeNull()
    expect(parseUnit('apples')).toBeUndefined()
  })
  it('converts inside a family only', () => {
    expect(convert(2, 'kg', 'g')).toBe(2000)
    expect(convert(1, 'lb', 'oz')).toBe(16)
    expect(convert(500, 'ml', 'l')).toBe(0.5)
    expect(convert(3, 'tsp', 'tbsp')).toBe(1)
    expect(convert(1, 'kg', 'l')).toBeNull()
    expect(convert(1, 'can', 'pack')).toBeNull()
    expect(convert(1, null, 'kg')).toBeNull()
    expect(convert(2, 'can', 'can')).toBe(2)
    expect(convert(2, null, null)).toBe(2)
  })
  it('knows families and compatibility', () => {
    expect(unitFamily('kg')).toBe('mass')
    expect(unitFamily('cup')).toBe('volume')
    expect(unitFamily(null)).toBe('count')
    expect(unitFamily('can')).toBe('named')
    expect(compatible('g', 'lb')).toBe(true)
    expect(compatible('g', 'ml')).toBe(false)
  })
  it('tidies metric amounts', () => {
    expect(tidy({ qty: 1500, unit: 'g' })).toEqual({ qty: 1.5, unit: 'kg' })
    expect(tidy({ qty: 0.25, unit: 'kg' })).toEqual({ qty: 250, unit: 'g' })
    expect(tidy({ qty: 2000, unit: 'ml' })).toEqual({ qty: 2, unit: 'l' })
    expect(tidy({ qty: 3000, unit: 'oz' })).toEqual({ qty: 3000, unit: 'oz' })
  })
  it('adds quantities', () => {
    expect(addQty({ qty: 500, unit: 'g' }, { qty: 1, unit: 'kg' })).toEqual({ qty: 1.5, unit: 'kg' })
    expect(addQty({ qty: 2, unit: null }, { qty: 3, unit: null })).toEqual({ qty: 5, unit: null })
    expect(addQty({ qty: 2, unit: 'kg' }, { qty: 1, unit: 'can' })).toBeNull()
    expect(addQty({ qty: null, unit: null }, { qty: 2, unit: 'l' })).toEqual({ qty: 2, unit: 'l' })
    expect(addQty({ qty: 2, unit: 'l' }, { qty: null, unit: null })).toEqual({ qty: 2, unit: 'l' })
    expect(addQty({ qty: null, unit: null }, { qty: null, unit: null })).toEqual({ qty: null, unit: null })
    expect(addQty({ qty: 0.1, unit: 'l' }, { qty: 0.2, unit: 'l' })?.qty).toBe(300) // tidied to ml, no float noise
  })
  it('subtracts quantities', () => {
    expect(subtractQty({ qty: 1, unit: 'kg' }, { qty: 400, unit: 'g' })).toEqual({ remaining: { qty: 600, unit: 'g' } })
    expect(subtractQty({ qty: 500, unit: 'g' }, { qty: 1, unit: 'kg' })).toEqual({ remaining: { qty: 0, unit: 'g' } })
    expect(subtractQty({ qty: 3, unit: null }, { qty: 1, unit: null })).toEqual({ remaining: { qty: 2, unit: null } })
    expect(subtractQty({ qty: 1, unit: 'kg' }, { qty: 1, unit: 'l' })).toBeNull()
    expect(subtractQty({ qty: 1, unit: 'kg' }, { qty: null, unit: null })).toBeNull()
  })
  it('formats quantities', () => {
    expect(formatQty({ qty: 1.5, unit: 'kg' })).toBe('1.5 kg')
    expect(formatQty({ qty: 2, unit: null })).toBe('2')
    expect(formatQty({ qty: 1500, unit: 'g' })).toBe('1.5 kg')
    expect(formatQty({ qty: 0.5, unit: 'cup' })).toBe('½ cup')
    expect(formatQty({ qty: 1.25, unit: 'tsp' })).toBe('1¼ tsp')
    expect(formatQty({ qty: null, unit: null })).toBe('')
  })
})

describe('text', () => {
  it('normalises names', () => {
    expect(normalizeName('  Crème   Fraîche! ')).toBe('creme fraiche')
  })
  it('stems plurals consistently', () => {
    for (const [a, b] of [['tomatoes', 'tomato'], ['cookies', 'cookie'], ['berries', 'berry'], ['peaches', 'peach'], ['pies', 'pie'], ['leaves', 'leaf'], ['loaves', 'loaf'], ['olives', 'olive']])
      expect(stem(a)).toBe(stem(b))
    expect(stem('hummus')).toBe('hummus')
    expect(stem('asparagus')).toBe('asparagus')
    expect(stem('gas')).toBe('gas')
  })
  it('builds a canonical key', () => {
    expect(canonicalKey('Cherry Tomatoes')).toBe(canonicalKey('cherry tomato'))
    expect(canonicalKey('')).toBe('')
  })
})

describe('aisles', () => {
  it('has a label and a default position for every aisle', () => {
    for (const a of AISLES) {
      expect(AISLE_LABELS[a]).toBeTruthy()
      expect(DEFAULT_AISLE_ORDER).toContain(a)
    }
    expect(new Set(DEFAULT_AISLE_ORDER).size).toBe(AISLES.length)
  })
  it('maps v1 labels', () => {
    for (const [label, key] of Object.entries(V1_CATEGORY_MAP)) expect(aisleFromLabel(label)).toBe(key)
  })
  it('reads labels and aliases', () => {
    expect(aisleFromLabel('Dairy:')).toBe('dairy_eggs')
    expect(aisleFromLabel('fruit & veg')).toBe('produce')
    expect(aisleFromLabel('Household')).toBe('household')
    expect(aisleFromLabel('nonsense')).toBeUndefined()
    expect(aisleFromLabel('')).toBeUndefined()
  })
  it('orders unknown aisles just before other', () => {
    expect(aislePosition('custom_x')).toBeLessThan(aislePosition('other'))
    expect(aislePosition('custom_x')).toBeGreaterThan(aislePosition('baby_pet'))
  })
  it('completes a partial store order and keeps other last', () => {
    const full = completeAisleOrder(['dairy_eggs', 'produce'])
    expect(full.slice(0, 2)).toEqual(['dairy_eggs', 'produce'])
    expect(full.at(-1)).toBe('other')
    expect(new Set(full).size).toBe(full.length)
    expect(full).toHaveLength(AISLES.length)
  })
  it('groups items in store order', () => {
    const items = [{ aisle: 'dairy_eggs', n: 'a' }, { aisle: 'produce', n: 'b' }, { aisle: 'dairy_eggs', n: 'c' }]
    expect(groupByAisle(items).map((g) => g.aisle)).toEqual(['produce', 'dairy_eggs'])
    expect(groupByAisle(items, completeAisleOrder(['dairy_eggs'])).map((g) => g.aisle)).toEqual(['dairy_eggs', 'produce'])
    expect(groupByAisle(items)[1].items.map((i) => i.n)).toEqual(['a', 'c'])
  })
})

describe('sprig, pinch and friends are named units', () => {
  it('only combine with themselves', () => {
    expect(parseUnit('sprigs')).toBe('sprig')
    expect(addQty({ qty: 2, unit: 'sprig' }, { qty: 3, unit: null })).toBeNull()
    expect(addQty({ qty: 2, unit: 'sprig' }, { qty: 3, unit: 'sprig' })).toEqual({ qty: 5, unit: 'sprig' })
  })
})
