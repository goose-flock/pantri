// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { importV1Lists } from '../v1import'

const v1 = [
  {
    id: 'list-1', name: 'Weekly', icon: '🛒', color: 'oklch(0.65 0.15 145)', dueDate: 123, createdAt: 10, updatedAt: 20,
    items: [
      { id: 'a', name: 'Apples', quantity: '6', category: 'Produce', checked: false, createdAt: 11 },
      { id: 'b', name: 'Milk', quantity: '2 l', category: 'Dairy & Eggs', checked: true, createdAt: 12 },
      { id: 'c', name: 'Saffron', quantity: 'a smidgen', notes: 'real one', category: 'Pantry', unavailable: true },
      { id: 'd', name: 'Thing', category: 'Weird' },
      { name: 'no id' },
    ],
  },
  { name: 'broken' },
]

describe('importV1Lists', () => {
  it('maps lists, items, categories, quantities and states', async () => {
    const { repos } = await setup()
    const r = await importV1Lists(repos, v1)
    expect(r).toEqual({ lists: 1, items: 4, skipped: 2 })
    const l = (await repos.lists.get('list-1'))!
    expect(l).toMatchObject({ name: 'Weekly', icon: '🛒', dueAt: 123, createdAt: 10 })
    const items = await repos.items.forList('list-1')
    const by = (n: string) => items.find((i) => i.name === n)!
    expect(by('Apples')).toMatchObject({ qty: 6, unit: null, aisle: 'produce', checked: false, normalizedName: 'apple' })
    expect(by('Milk')).toMatchObject({ qty: 2, unit: 'l', aisle: 'dairy_eggs', checked: true })
    expect(by('Saffron')).toMatchObject({ qty: null, unavailable: true, aisle: 'pantry', note: 'real one; a smidgen' })
    expect(by('Thing').aisle).toBe('other')
    expect(by('Apples').sourceApp).toBe('v1')
  })
  it('is idempotent (same ids update in place)', async () => {
    const { repos } = await setup()
    await importV1Lists(repos, v1)
    await importV1Lists(repos, v1)
    expect(await repos.lists.all()).toHaveLength(1)
    expect(await repos.items.forList('list-1')).toHaveLength(4)
  })
  it('ignores non-array input', async () => {
    const { repos } = await setup()
    expect(await importV1Lists(repos, { lists: [] })).toEqual({ lists: 0, items: 0, skipped: 0 })
    expect(await importV1Lists(repos, null)).toEqual({ lists: 0, items: 0, skipped: 0 })
  })
})
