// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { collectListRows, filterToList, type Changes } from '../sync'
import { setup } from './helpers'

describe('collectListRows and filterToList', () => {
  it('collects the list row and every item row of that list, tombstones included, and nothing else', async () => {
    const a = await setup()
    const l1 = await a.repos.lists.create({ name: 'Weekly' })
    const l2 = await a.repos.lists.create({ name: 'Party' })
    const milk = (await a.repos.items.add(l1.id, { name: 'milk' })).item
    const eggs = (await a.repos.items.add(l1.id, { name: 'eggs' })).item
    await a.repos.items.add(l2.id, { name: 'chips' })
    await a.repos.items.remove(eggs.id)
    await a.repos.stores.create({ name: 'Market' })
    await a.repos.overrides.set('milk', 'pantry')
    await a.repos.settings.set('currency', 'EUR')
    const rows = await collectListRows(a.db, l1.id)
    expect(Object.keys(rows).sort()).toEqual(['item', 'list'])
    expect(rows.list!.map((r) => r.id)).toEqual([l1.id])
    expect(rows.item!.map((r) => r.id).sort()).toEqual([milk.id, eggs.id].sort())
    expect(rows.item!.find((r) => r.id === eggs.id)!.deleted).toBe(1)
    expect(rows.item!.every((r) => r.list_id === l1.id)).toBe(true)
  })

  it('carries added_by', async () => {
    const a = await setup()
    const l = await a.repos.lists.create({ name: 'Weekly' })
    await a.repos.items.add(l.id, { name: 'milk', addedBy: 'Ana' })
    expect((await collectListRows(a.db, l.id)).item![0].added_by).toBe('Ana')
  })

  it('an unknown list has no rows', async () => {
    const a = await setup()
    expect(await collectListRows(a.db, 'nope')).toEqual({ list: [], item: [] })
  })

  it('filterToList keeps the list row and the items of that list, and drops every other table and row', () => {
    const changes = {
      list: [{ id: 'l1', updated_at: 1 }, { id: 'l2', updated_at: 1 }],
      item: [{ id: 'a', list_id: 'l1', updated_at: 1 }, { id: 'b', list_id: 'l2', updated_at: 1 }],
      store: [{ id: 's', updated_at: 1 }],
      setting: [{ id: 'currency', updated_at: 1 }],
      category_override: [{ id: 'milk', updated_at: 1 }],
    } as unknown as Changes
    expect(filterToList(changes, 'l1')).toEqual({ list: [{ id: 'l1', updated_at: 1 }], item: [{ id: 'a', list_id: 'l1', updated_at: 1 }] })
    expect(filterToList({}, 'l1')).toEqual({ list: [], item: [] })
  })
})
