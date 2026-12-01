// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Item } from '../../../data/types'
import { DEFAULT_AISLE_ORDER } from '../../../domain/categories'
import { aisleBlocks, doneCount, itemCount, openCount } from '../blocks'
import { amountText, aisleLabel, columnsFor, displayName, forText } from '../format'
import { gridRows } from '../grid'

let n = 0
const item = (name: string, aisle: string, o: Partial<Item> = {}): Item => ({
  id: `i${++n}`, listId: 'l', name, normalizedName: name, qty: null, unit: null, aisle, note: null, priceCents: null,
  checked: false, unavailable: false, checkedAt: null, checkedBy: null, sourceApp: null, sourceRef: null, sourceTitle: null,
  addedBy: null, position: n, createdAt: n, updatedAt: n, ...o,
})
const view = (items: Item[]) => ({
  aisleOrder: DEFAULT_AISLE_ORDER,
  labels: {} as Record<string, string>,
  open: [...new Set(items.filter((i) => !i.checked && !i.unavailable).map((i) => i.aisle))].map((aisle) => ({
    aisle,
    items: items.filter((i) => i.aisle === aisle && !i.checked && !i.unavailable),
  })),
  unavailable: items.filter((i) => i.unavailable),
  done: items.filter((i) => i.checked),
})

describe('gridRows', () => {
  const items = [
    item('Bread', 'bakery'), item('Rolls', 'bakery'), item('Loaf', 'bakery'),
    item('Spinach', 'produce', { checked: true }), item('Tomatoes', 'produce', { checked: true }),
    item('Rice', 'pantry', { unavailable: true }), item('Penne', 'pantry'),
  ]
  const blocks = aisleBlocks(view(items))

  it('two columns, filled left to right, aisle by aisle in store order', () => {
    const rows = gridRows(blocks, 2)
    expect(rows.map((r) => (r.kind === 'header' ? `# ${r.aisle}` : r.cells.map((c) => c.item.name).join('|')))).toEqual([
      '# produce', 'Spinach|Tomatoes',
      '# bakery', 'Bread|Rolls', 'Loaf',
      '# pantry', 'Rice|Penne',
    ])
  })
  it('one column above font scale 1.5', () => {
    expect(columnsFor(1.5)).toBe(2)
    expect(columnsFor(1.51)).toBe(1)
    const rows = gridRows(blocks, 1)
    expect(rows.filter((r) => r.kind === 'cells').every((r) => r.kind === 'cells' && r.cells.length === 1)).toBe(true)
    expect(rows.filter((r) => r.kind === 'cells')).toHaveLength(7)
  })
  it('an aisle with nothing left to get says DONE, and ticked cells stay in their aisle', () => {
    const rows = gridRows(blocks, 2)
    const produce = rows[0]
    expect(produce).toMatchObject({ kind: 'header', open: 0, done: true })
    expect(rows[1]).toMatchObject({ kind: 'cells' })
    if (rows[1].kind === 'cells') expect(rows[1].cells.map((c) => c.state)).toEqual(['done', 'done'])
  })
  it('Not here cells stay in place and do not count as to get', () => {
    const pantry = blocks.find((b) => b.aisle === 'pantry')!
    expect(pantry.rows.map((r) => [r.item.name, r.state])).toEqual([['Rice', 'missing'], ['Penne', 'open']])
    expect(pantry.open).toBe(1)
  })
  it('marks the last cell row of each aisle', () => {
    const cells = gridRows(blocks, 2).filter((r) => r.kind === 'cells')
    expect(cells.map((r) => r.kind === 'cells' && r.last)).toEqual([true, false, true, true])
  })
  it('counts open, done and all items', () => {
    expect(openCount(blocks)).toBe(4)
    expect(doneCount(blocks)).toBe(2)
    expect(itemCount(blocks)).toBe(7)
  })
  it('takes the listView data directly', () => {
    expect(gridRows(view(items), 2)).toEqual(gridRows(blocks, 2))
  })
  it('an empty list has no rows', () => {
    expect(gridRows(aisleBlocks(view([])), 2)).toEqual([])
  })
})

describe('format', () => {
  it('amounts as shown on screen', () => {
    expect(amountText(400, 'g')).toBe('400 g')
    expect(amountText(6, null)).toBe('×6')
    expect(amountText(2, 'l')).toBe('2 L')
    expect(amountText(1.5, 'kg')).toBe('1.5 kg')
    expect(amountText(null, null)).toBe('')
    expect(amountText(1, 'jar')).toBe('1 jar')
  })
  it('what a line is for', () => {
    expect(forText('Week of 30 Nov')).toBe('for Week of 30 Nov')
    expect(forText('  Carbonara ')).toBe('for Carbonara')
    expect(forText(null)).toBe('')
    expect(forText('')).toBe('')
    // Shown as written (not uppercased) and whole: the label is never shortened.
    expect(forText('Week of 30 Nov')).not.toBe(forText('Week of 30 Nov').toUpperCase())
    expect(forText('Week of 30 Nov')).toMatch(/30 Nov$/)
  })
  it('names and aisle labels', () => {
    expect(displayName('sourdough loaf')).toBe('Sourdough loaf')
    expect(aisleLabel('meat_seafood')).toBe('Meat & Seafood')
    expect(aisleLabel('pantry', { pantry: 'Aisle 4: tins' })).toBe('Aisle 4: tins')
    expect(aisleLabel('mystery')).toBe('mystery')
  })
})
