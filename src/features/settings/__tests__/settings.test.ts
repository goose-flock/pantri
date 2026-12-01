// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { LOCAL } from '../../../data/keys'
import { ALL_TABLES } from '../../../data/schema'
import { confirmMatches, deleteEverything, fileNameFor, NAME_MAX, saveDeviceName } from '../store'

describe('the phone name', () => {
  it('is trimmed, cut at 20 characters, and absent when empty', async () => {
    const { repos } = await setup()
    expect(await saveDeviceName(repos, '  Ana  ')).toBe('Ana')
    expect(await repos.local.get(LOCAL.deviceName, null)).toBe('Ana')
    expect(await saveDeviceName(repos, 'x'.repeat(40))).toHaveLength(NAME_MAX)
    expect(await saveDeviceName(repos, '   ')).toBe('')
    expect(await repos.local.get(LOCAL.deviceName, null)).toBeNull()
  })
})

describe('delete everything on this phone', () => {
  it('leaves every share, empties every table including the local-only ones, and makes a Shopping list', async () => {
    const { repos, db } = await setup()
    const a = await repos.lists.create({ name: 'Weekly' })
    const b = await repos.lists.create({ name: 'Party' })
    await repos.items.add(a.id, { name: 'milk' })
    const store = await repos.stores.create({ name: 'Market' })
    await repos.stores.setAisleOrder(store.id, ['frozen'])
    await repos.templates.create({ name: 'T', items: [{ name: 'eggs' }] })
    await repos.stock.upsertByName({ name: 'rice' })
    await repos.overrides.set('milk', 'pantry')
    await repos.settings.set('currency', 'EUR')
    await repos.local.set(LOCAL.deviceName, 'Ana')
    await repos.local.set(LOCAL.currentList, b.id)
    await repos.trips.add({ listId: a.id, storeId: store.id, startedAt: 1, finishedAt: 2, walk: false, openAtStart: 1, ticks: [] })
    await repos.shareLinks.put({ listId: a.id, shareId: 's', code: 'ABCDEF', token: 't', rev: 1, known: {}, peers: 2, lastSyncAt: null, state: 'ok' })

    const left: string[] = []
    const fresh = await deleteEverything(repos, async (id) => {
      left.push(id)
    })
    expect(left).toEqual([a.id])
    expect(fresh.name).toBe('Shopping list')
    for (const t of ALL_TABLES) {
      const n = (await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n
      if (t === 'list') expect(n).toBe(1)
      else if (t === 'local_kv') expect(n).toBe(1) // ui.currentList of the new list
      else expect(n, t).toBe(0)
    }
    expect(await repos.local.get(LOCAL.deviceName, null)).toBeNull()
    expect(await repos.local.get(LOCAL.currentList, null)).toBe(fresh.id)
    expect((await repos.lists.all()).map((l) => l.name)).toEqual(['Shopping list'])
  })

  it('goes on when leaving a share fails', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'Weekly' })
    await repos.shareLinks.put({ listId: a.id, shareId: 's', code: 'ABCDEF', token: 't', rev: 1, known: {}, peers: 2, lastSyncAt: null, state: 'ok' })
    const fresh = await deleteEverything(repos, async () => {
      throw new Error('offline')
    })
    expect(fresh.name).toBe('Shopping list')
    expect(await repos.shareLinks.all()).toEqual([])
  })

  it('wants DELETE typed', () => {
    expect(confirmMatches('DELETE')).toBe(true)
    expect(confirmMatches(' delete ')).toBe(true)
    expect(confirmMatches('delet')).toBe(false)
  })
})

describe('fileNameFor', () => {
  it('makes a safe file name', () => {
    expect(fileNameFor('Weekly shop', 'csv')).toBe('Weekly-shop.csv')
    expect(fileNameFor('Cafe au lait / Fete', 'csv')).toBe('Cafe-au-lait-Fete.csv')
    expect(fileNameFor('???', 'csv')).toBe('pantri-list.csv')
  })
})
