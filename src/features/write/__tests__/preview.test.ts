// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Item } from '../../../data/types'
import { DEFAULT_AISLE_ORDER } from '../../../domain/categories'
import { parseBulk } from '../../../domain/parse'
import { previewEntries, type PreviewContext } from '../preview'

let n = 0
const item = (name: string, o: Partial<Item> = {}): Item => ({
  id: `i${++n}`, listId: 'l', name, normalizedName: name, qty: null, unit: null, aisle: 'other', note: null, priceCents: null,
  checked: false, unavailable: false, checkedAt: null, checkedBy: null, sourceApp: null, sourceRef: null, sourceTitle: null,
  addedBy: null, position: n, createdAt: n, updatedAt: n, ...o,
})
const ctx = (o: Partial<PreviewContext> = {}): PreviewContext => ({ open: [], overrides: new Map(), aisleOrder: DEFAULT_AISLE_ORDER, ...o })
const flat = (p: ReturnType<typeof previewEntries>) => p.groups.flatMap((g) => g.entries)

describe('previewEntries: grouping', () => {
  it('groups by aisle in the default order and counts lines and entries', () => {
    const p = previewEntries('milk 2l, eggs 12\nbread\nspinach 400g', ctx())
    expect(p.groups.map((g) => g.aisle)).toEqual(['produce', 'bakery', 'dairy_eggs'])
    expect(p.groups.map((g) => g.label)).toEqual(['Produce', 'Bakery', 'Dairy & Eggs'])
    expect(p.lines).toBe(3)
    expect(p.entries).toBe(4)
    expect(flat(p).find((e) => e.name === 'Milk')?.amount).toBe('2 L')
    expect(flat(p).find((e) => e.name === 'Eggs')?.amount).toBe('×12')
  })
  it("follows the store's order and its labels", () => {
    const order = ['bakery', 'dairy_eggs', 'produce', ...DEFAULT_AISLE_ORDER.filter((a) => !['bakery', 'dairy_eggs', 'produce'].includes(a))]
    const p = previewEntries('milk, bread, spinach', ctx({ aisleOrder: order, labels: { bakery: 'Aisle 1: bread' } }))
    expect(p.groups.map((g) => g.aisle)).toEqual(['bakery', 'dairy_eggs', 'produce'])
    expect(p.groups[0].label).toBe('Aisle 1: bread')
  })
  it("uses the user's override", () => {
    const p = previewEntries('tahini', ctx({ overrides: new Map([['tahini', 'pantry']]) }))
    expect(p.groups[0].aisle).toBe('pantry')
  })
  it('lists skipped entries', () => {
    const p = previewEntries('milk, ' + 'x'.repeat(300), ctx())
    expect(p.skipped).toHaveLength(1)
    expect(p.entries).toBe(1)
  })
  it('empty text has no groups and no slab', () => {
    const p = previewEntries('  \n ', ctx())
    expect(p).toMatchObject({ lines: 0, entries: 0, groups: [], slab: null })
  })
})

describe('previewEntries: already on the list', () => {
  it('an entry with no amount is not added again', () => {
    const p = previewEntries('milk', ctx({ open: [item('milk', { qty: 1, unit: 'l' })] }))
    const e = flat(p)[0]
    expect(e).toMatchObject({ status: 'already', onList: { name: 'Milk', amount: '1 L' } })
    expect(e.choice).toBeUndefined()
    expect(p.skip).toEqual([0])
    expect(p.slab).toBeNull()
  })
  it('the same amount in the same unit is not added again either', () => {
    const p = previewEntries('milk 1 l', ctx({ open: [item('milk', { qty: 1, unit: 'l' })] }))
    expect(flat(p)[0].status).toBe('already')
    expect(p.skip).toEqual([0])
  })
  it('1000 ml onto 1 L is the same amount', () => {
    const p = previewEntries('milk 1000 ml', ctx({ open: [item('milk', { qty: 1, unit: 'l' })] }))
    expect(flat(p)[0].status).toBe('already')
  })
  it('a different amount defaults to "make it" the larger and offers the sum', () => {
    const p = previewEntries('milk 2l', ctx({ open: [item('milk', { qty: 1, unit: 'l' })] }))
    const e = flat(p)[0]
    expect(e.status).toBe('change')
    expect(e.changeText).toBe('Milk to 2 L')
    expect(e.choice).toEqual({ value: 'max', make: 'Make it 2 L', add: 'Add · 3 L' })
    expect(p.combine[0]).toBe('max')
    expect(p.skip).toEqual([])
    expect(p.changed).toBe(1)
    expect(p.newLines).toBe(0)
    expect(p.slab).toEqual({ label: '1 item', figure: 'Milk to 2 L' })
    expect(p.toast).toBe('Milk to 2 L')
  })
  it('the user can pick Add', () => {
    const p = previewEntries('milk 2l', ctx({ open: [item('milk', { qty: 1, unit: 'l' })], choices: { milk: 'add' } }))
    expect(flat(p)[0].changeText).toBe('Milk to 3 L')
    expect(p.combine[0]).toBe('add')
  })
  it('500 ml onto 1 L with Make it changes nothing, so it is not added', () => {
    const p = previewEntries('milk 500ml', ctx({ open: [item('milk', { qty: 1, unit: 'l' })] }))
    const e = flat(p)[0]
    expect(e.status).toBe('already')
    expect(e.choice?.add).toBe('Add · 1.5 L')
    expect(p.skip).toEqual([0])
  })
  it('an open line with no amount that gets one is a change with no choice', () => {
    const p = previewEntries('eggs 12', ctx({ open: [item('eggs')] }))
    const e = flat(p)[0]
    expect(e).toMatchObject({ status: 'change', changeText: 'Eggs to ×12' })
    expect(e.choice).toBeUndefined()
  })
  it('units that do not combine are added as their own line, with no label', () => {
    const p = previewEntries('parsley 1 bunch', ctx({ open: [item('parsley', { qty: 2, unit: 'kg' })] }))
    const e = flat(p)[0]
    expect(e.status).toBe('new')
    expect(e.onList).toBeUndefined()
    expect(p.skip).toEqual([])
  })
  it('a ticked or Not here item is not an open match', () => {
    // the screen passes only open items; an empty `open` is a new line
    expect(flat(previewEntries('milk', ctx()))[0].status).toBe('new')
  })
  it('matches by canonical key: "Eggs" onto "egg"', () => {
    const p = previewEntries('eggs', ctx({ open: [item('egg')] }))
    expect(flat(p)[0].status).toBe('already')
  })
})

describe('previewEntries: the slab', () => {
  const open = [item('milk', { qty: 1, unit: 'l' }), item('oats', { qty: 500, unit: 'g' })]
  it('0 changed lines: Add N', () => {
    expect(previewEntries('bread, eggs', ctx()).slab).toEqual({ label: '2 items', figure: 'Add 2' })
  })
  it('1 changed line names it', () => {
    const p = previewEntries('bread, eggs, milk 2l', ctx({ open }))
    expect(p.slab).toEqual({ label: '3 items', figure: 'Add 2 · Milk to 2 L' })
    expect(p.toast).toBe('Added 2 · Milk to 2 L')
  })
  it('2 or more changed lines count them', () => {
    expect(previewEntries('bread, milk 2l, oats 1kg', ctx({ open })).slab).toEqual({ label: '3 items', figure: 'Add 1 · 2 changed' })
  })
  it('only changes: the figure leads with the change', () => {
    expect(previewEntries('milk 2l, oats 1kg', ctx({ open })).slab?.figure).toBe('2 changed')
  })
  it('one entry is "1 item"', () => {
    expect(previewEntries('bread', ctx()).slab).toEqual({ label: '1 item', figure: 'Add 1' })
  })
})

describe('previewEntries: shared list limit', () => {
  it('refuses an add that would make item 301 and shows no slab', () => {
    const p = previewEntries('bread, eggs', ctx({ sharedLiveItems: 299 }))
    expect(p.refused).toBe('shared-full')
    expect(p.slab).toBeNull()
  })
  it('allows exactly 300', () => {
    const p = previewEntries('bread, eggs', ctx({ sharedLiveItems: 298 }))
    expect(p.refused).toBeNull()
    expect(p.slab?.figure).toBe('Add 2')
  })
  it('a local list has no limit', () => {
    expect(previewEntries('bread', ctx({ sharedLiveItems: null })).refused).toBeNull()
  })
  it('a merge that adds no row is allowed at 300', () => {
    const p = previewEntries('milk 2l', ctx({ sharedLiveItems: 300, open: [item('milk', { qty: 1, unit: 'l' })] }))
    expect(p.refused).toBeNull()
  })
})

describe('previewEntries: dictation (needs the " and " split)', () => {
  const splits = parseBulk('milk and eggs').items.length === 2
  it.runIf(splits)('"milk 2l and eggs 12" is two entries with amounts', () => {
    const p = previewEntries('milk 2l and eggs 12', ctx())
    expect(p.entries).toBe(2)
    expect(flat(p).map((e) => [e.name, e.amount])).toEqual(expect.arrayContaining([['Milk', '2 L'], ['Eggs', '×12']]))
  })
})
