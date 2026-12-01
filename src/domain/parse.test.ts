// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { parseBulk, parseLine, splitEntries } from './parse'

const p = (s: string) => {
  const r = parseLine(s)
  return r && { name: r.name, qty: r.qty, unit: r.unit, note: r.note }
}

describe('parseLine: leading quantity', () => {
  it.each([
    ['2 kg rice', { name: 'rice', qty: 2, unit: 'kg', note: null }],
    ['500g pasta', { name: 'pasta', qty: 500, unit: 'g', note: null }],
    ['1.5 l milk', { name: 'milk', qty: 1.5, unit: 'l', note: null }],
    ['1,5 kg flour', { name: 'flour', qty: 1.5, unit: 'kg', note: null }],
    ['3 apples', { name: 'apples', qty: 3, unit: null, note: null }],
    ['12 eggs', { name: 'eggs', qty: 12, unit: null, note: null }],
    ['2 cans chopped tomatoes', { name: 'chopped tomatoes', qty: 2, unit: 'can', note: null }],
    ['1 head of lettuce', { name: 'lettuce', qty: 1, unit: 'head', note: null }],
    ['2 slices of ham', { name: 'ham', qty: 2, unit: 'slice', note: null }],
    ['1 1/2 cups flour', { name: 'flour', qty: 1.5, unit: 'cup', note: null }],
    ['1/2 cup sugar', { name: 'sugar', qty: 0.5, unit: 'cup', note: null }],
    ['½ cup sugar', { name: 'sugar', qty: 0.5, unit: 'cup', note: null }],
    ['1½ tsp salt', { name: 'salt', qty: 1.5, unit: 'tsp', note: null }],
    ['2-3 lemons', { name: 'lemons', qty: 3, unit: null, note: null }],
    ['2 to 4 onions', { name: 'onions', qty: 4, unit: null, note: null }],
    ['a dozen eggs', { name: 'eggs', qty: 12, unit: null, note: null }],
    ['half a dozen eggs', { name: 'eggs', qty: 6, unit: null, note: null }],
    ['half a kg flour', { name: 'flour', qty: 0.5, unit: 'kg', note: null }],
    ['an avocado', { name: 'avocado', qty: 1, unit: null, note: null }],
    ['two bananas', { name: 'bananas', qty: 2, unit: null, note: null }],
    ['2x milk', { name: 'milk', qty: 2, unit: null, note: null }],
    ['2 x milk', { name: 'milk', qty: 2, unit: null, note: null }],
    ['x2 milk', { name: 'milk', qty: 2, unit: null, note: null }],
    ['2 x 500 g pasta', { name: 'pasta', qty: 1000, unit: 'g', note: null }],
    ['6 pcs bagels', { name: 'bagels', qty: 6, unit: null, note: null }],
    ['1,000 g oats', { name: 'oats', qty: 1000, unit: 'g', note: null }],
    ['2 lbs ground beef', { name: 'ground beef', qty: 2, unit: 'lb', note: null }],
  ])('%s', (input, want) => expect(p(input)).toEqual(want))
})

describe('parseLine: trailing quantity, notes and names that look like quantities', () => {
  it.each([
    ['milk x2', { name: 'milk', qty: 2, unit: null, note: null }],
    ['milk ×3', { name: 'milk', qty: 3, unit: null, note: null }],
    ['rice 2 kg', { name: 'rice', qty: 2, unit: 'kg', note: null }],
    ['olive oil 500ml', { name: 'olive oil', qty: 500, unit: 'ml', note: null }],
    ['milk: 2 l', { name: 'milk', qty: 2, unit: 'l', note: null }],
    ['milk - 2', { name: 'milk', qty: 2, unit: null, note: null }],
    ['milk - lactose free', { name: 'milk', qty: null, unit: null, note: 'lactose free' }],
    ['milk (lactose free)', { name: 'milk', qty: null, unit: null, note: 'lactose free' }],
    ['milk (2)', { name: 'milk', qty: 2, unit: null, note: null }],
    ['milk (2 l)', { name: 'milk', qty: 2, unit: 'l', note: null }],
    ['2 l milk (oat)', { name: 'milk', qty: 2, unit: 'l', note: 'oat' }],
    ['eggs', { name: 'eggs', qty: null, unit: null, note: null }],
    ['7up', { name: '7up', qty: null, unit: null, note: null }],
    ['Coca-Cola', { name: 'Coca-Cola', qty: null, unit: null, note: null }],
    ['half and half', { name: 'half and half', qty: null, unit: null, note: null }],
    ['half-fat milk', { name: 'half-fat milk', qty: null, unit: null, note: null }],
    ['xylitol', { name: 'xylitol', qty: null, unit: null, note: null }],
    ['vitamin b12', { name: 'vitamin b12', qty: null, unit: null, note: null }],
  ])('%s', (input, want) => expect(p(input)).toEqual(want))

  it('returns null for empty or number-only input', () => {
    expect(parseLine('')).toBeNull()
    expect(parseLine('   ')).toBeNull()
    expect(parseLine('12')).toBeNull()
    expect(parseLine('- ')).toBeNull()
    expect(parseLine('!!!')).toBeNull()
  })

  it('refuses absurd quantities', () => {
    expect(p('99999999 apples')?.qty).toBeNull()
  })
})

describe('parseLine: markers', () => {
  it('strips bullets and numbering', () => {
    expect(p('- milk')?.name).toBe('milk')
    expect(p('* milk')?.name).toBe('milk')
    expect(p('• milk')?.name).toBe('milk')
    expect(p('1) milk')?.name).toBe('milk')
    expect(p('2. milk')?.name).toBe('milk')
  })
  it('does not eat "2. 5 kg" style quantities as numbering', () => {
    expect(p('2 kg rice')?.qty).toBe(2)
  })
  it('reads checkboxes', () => {
    expect(parseLine('- [x] milk')?.checked).toBe(true)
    expect(parseLine('[ ] milk')?.checked).toBe(false)
    expect(parseLine('☑ milk')?.checked).toBe(true)
    expect(parseLine('milk')?.checked).toBeUndefined()
  })
})

describe('splitEntries', () => {
  it('splits on commas and semicolons', () => {
    expect(splitEntries('2 kg rice, milk x2; eggs')).toEqual(['2 kg rice', 'milk x2', 'eggs'])
  })
  it('keeps decimal commas and commas inside parentheses', () => {
    expect(splitEntries('1,5 kg rice, milk (semi, skimmed)')).toEqual(['1,5 kg rice', 'milk (semi, skimmed)'])
  })
})

describe('parseBulk', () => {
  it('handles the brief example', () => {
    const r = parseBulk('2 kg rice, milk x2, eggs')
    expect(r.items.map((i) => [i.name, i.qty, i.unit])).toEqual([
      ['rice', 2, 'kg'],
      ['milk', 2, null],
      ['eggs', null, null],
    ])
    expect(r.skipped).toEqual([])
  })
  it('handles multiple lines, blanks and CRLF', () => {
    const r = parseBulk('milk\r\n\r\nbread, butter\r\n')
    expect(r.items.map((i) => i.name)).toEqual(['milk', 'bread', 'butter'])
  })
  it('applies aisle headers until a blank line', () => {
    const r = parseBulk('Dairy:\nmilk\neggs\n\nbread\nProduce: apples, pears')
    expect(r.items.map((i) => [i.name, i.aisle])).toEqual([
      ['milk', 'dairy_eggs'],
      ['eggs', 'dairy_eggs'],
      ['bread', undefined],
      ['apples', 'produce'],
      ['pears', 'produce'],
    ])
  })
  it('does not mistake "milk: 2 l" for an aisle header', () => {
    const r = parseBulk('milk: 2 l')
    expect(r.items[0]).toMatchObject({ name: 'milk', qty: 2, unit: 'l' })
    expect(r.items[0].aisle).toBeUndefined()
  })
  it('skips junk and over-long entries, caps the count', () => {
    const long = 'x'.repeat(300)
    const r = parseBulk(`milk, ${long}, ???`)
    expect(r.items.map((i) => i.name)).toEqual(['milk'])
    expect(r.skipped).toHaveLength(2)
    const many = parseBulk(Array.from({ length: 600 }, (_, i) => `item${i}`).join('\n'))
    expect(many.items).toHaveLength(500)
    expect(many.skipped).toHaveLength(100)
  })
  it('never throws on arbitrary input', () => {
    for (const s of ['(((', ')))', ',,,', '\u0000', '½½½', '1/0 apples', '-', '::', '1 1/0 x', 'x', '×', '2 x', '😀', '\n\n\n'])
      expect(() => parseBulk(s)).not.toThrow()
  })
})

describe('parseBulk: common shopping shapes', () => {
  const bulk = (s: string) => parseBulk(s).items.map((i) => [i.name, i.qty, i.unit])
  it('a trailing bare count is a quantity', () => {
    expect(bulk('eggs 12')).toEqual([['eggs', 12, null]])
    expect(bulk('milk 2')).toEqual([['milk', 2, null]])
    expect(bulk('bananas 6')).toEqual([['bananas', 6, null]])
    expect(bulk('7up')).toEqual([['7up', null, null]])
  })
  it('a quantity with no thing is not an item named after the unit', () => {
    expect(parseBulk('1 l')).toMatchObject({ items: [], skipped: ['1 l'] })
    expect(parseBulk('1.5kg')).toMatchObject({ items: [], skipped: ['1.5kg'] })
    expect(parseLine('1 l')).toBeNull()
  })
  it('an amount-only entry after a comma attaches to the entry before it', () => {
    expect(bulk('tomatoes, 400 g')).toEqual([['tomatoes', 400, 'g']])
    expect(bulk('eggs, 12')).toEqual([['eggs', 12, null]])
    expect(bulk('rice 1 kg, 400 g')).toEqual([['rice', 1, 'kg']]) // already has an amount: the stray entry is skipped
  })
  it('unit+noun compounds are not a unit', () => {
    expect(bulk('2 can openers')).toEqual([['can openers', 2, null]])
    expect(bulk('2 cans tomatoes')).toEqual([['tomatoes', 2, 'can']])
  })
  it('x2 followed by a comma and a new count splits', () => {
    expect(bulk('milk x2,3 eggs')).toEqual([['milk', 2, null], ['eggs', 3, null]])
    expect(bulk('2,5 kg flour')).toEqual([['flour', 2.5, 'kg']])
  })
  it('sprigs and pinches are units, not part of the name', () => {
    expect(bulk('3 sprigs thyme')).toEqual([['thyme', 3, 'sprig']])
    expect(bulk('a pinch of salt')).toEqual([['salt', 1, 'pinch']])
  })
})
