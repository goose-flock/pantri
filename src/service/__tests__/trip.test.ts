// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { LOCAL } from '../../data/keys'
import { emptyWalk, type WalkState } from '../../features/walk/session'
import { finishShop, undoFinish } from '../trip'

async function shop() {
  const c = await setup()
  const store = await c.repos.stores.create({ name: 'Market' })
  const list = await c.repos.lists.create({ name: 'Weekly', storeId: store.id })
  const add = async (name: string, qty?: number, unit?: string) => (await c.repos.items.add(list.id, { name, qty, unit })).item
  return { ...c, store, list, add }
}

describe('finishShop', () => {
  it('writes the trip from the ticked items before clearing them, with their ticks', async () => {
    const { repos, list, store, add } = await shop()
    const milk = await add('milk', 2, 'l')
    const eggs = await add('eggs', 12)
    await add('rice')
    await repos.items.setChecked(milk.id, true)
    const t1 = (await repos.items.get(milk.id))!.checkedAt!
    await repos.items.setChecked(eggs.id, true)
    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk: null, deviceName: null })
    expect(r.cleared).toBe(2)
    const trip = (await repos.trips.get(r.tripId))!
    expect(trip).toMatchObject({ listId: list.id, storeId: store.id, walk: false, openAtStart: 3 })
    expect(trip.ticks.map((t) => [t.name, t.qty, t.unit, t.key])).toEqual([['milk', 2, 'l', 'milk'], ['eggs', 12, null, 'egg']])
    expect(trip.ticks[0].at).toBe(t1)
    expect(trip.startedAt).toBe(t1)
    // the ticked items are gone from the list, the open one stays
    expect((await repos.items.forList(list.id)).map((i) => i.name)).toEqual(['rice'])
    // what was bought is in the pantry, what was not ticked is not
    expect((await repos.stock.all()).map((x) => x.name).sort()).toEqual(['eggs', 'milk'])
  })

  it('takes walk, started_at and open_at_start from the session, and ends it', async () => {
    const { repos, list, add } = await shop()
    const a = await add('milk')
    await add('rice')
    await repos.items.setChecked(a.id, true)
    const walk: WalkState = { ...emptyWalk(list.id), active: true, startedAt: 111, lastTickAt: 222, openAtStart: 7 }
    await repos.local.set(LOCAL.walk(list.id), walk)
    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk, deviceName: 'Ana' })
    const trip = (await repos.trips.get(r.tripId))!
    expect(trip).toMatchObject({ walk: true, startedAt: 111, openAtStart: 7 })
    expect(await repos.local.get(LOCAL.walk(list.id), null)).toBeNull()
  })

  it('a lone candidate tick does not make it a walk', async () => {
    const { repos, list, add } = await shop()
    const a = await add('milk')
    await repos.items.setChecked(a.id, true)
    const walk: WalkState = { ...emptyWalk(list.id), candidateTickAt: 5, openAtStart: 4 }
    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk, deviceName: null })
    expect((await repos.trips.get(r.tripId))!.walk).toBe(false)
  })

  it('keeps Not here items by default and removes them on request', async () => {
    for (const mode of ['keep', 'remove'] as const) {
      const { repos, list, add } = await shop()
      const a = await add('milk')
      const b = await add('basmati rice')
      await repos.items.setChecked(a.id, true)
      await repos.items.setUnavailable(b.id, true)
      const r = await finishShop(repos, list.id, { unavailable: mode, walk: null, deviceName: null })
      expect(r.removedUnavailable).toBe(mode === 'remove' ? 1 : 0)
      expect((await repos.items.forList(list.id)).length).toBe(mode === 'remove' ? 0 : 1)
    }
  })
})

describe('undoFinish', () => {
  it('restores and re-ticks exactly the cleared items and removes the trip', async () => {
    const { repos, list, add } = await shop()
    const a = await add('milk', 2, 'l')
    const b = await add('eggs', 12)
    const c = await add('rice')
    await repos.items.setChecked(a.id, true)
    await repos.items.setChecked(b.id, true)
    const before = (await repos.items.get(a.id))!
    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk: null, deviceName: null })
    expect((await repos.items.forList(list.id)).map((i) => i.id)).toEqual([c.id])
    await undoFinish(repos, r.tripId)
    const items = await repos.items.forList(list.id)
    expect(items.map((i) => i.name).sort()).toEqual(['eggs', 'milk', 'rice'])
    const milk = items.find((i) => i.id === a.id)!
    expect(milk.checked).toBe(true)
    expect(milk.checkedAt).toBe(before.checkedAt)
    expect(items.find((i) => i.id === c.id)!.checked).toBe(false)
    expect(await repos.trips.get(r.tripId)).toBeNull()
  })

  it('brings back removed Not here items and the walk session', async () => {
    const { repos, list, add } = await shop()
    const a = await add('milk')
    const b = await add('basmati rice')
    await repos.items.setChecked(a.id, true)
    await repos.items.setUnavailable(b.id, true)
    const walk: WalkState = { ...emptyWalk(list.id), active: true, startedAt: 10, lastTickAt: 20, openAtStart: 2 }
    const r = await finishShop(repos, list.id, { unavailable: 'remove', walk, deviceName: null })
    expect(await repos.items.forList(list.id)).toHaveLength(0)
    await undoFinish(repos, r.tripId)
    const items = await repos.items.forList(list.id)
    expect(items).toHaveLength(2)
    expect(items.find((i) => i.id === b.id)).toMatchObject({ unavailable: true, checked: false })
    expect(await repos.local.get(LOCAL.walk(list.id), null)).toEqual(walk)
  })

  it('an unknown trip is a no-op', async () => {
    const { repos } = await shop()
    await expect(undoFinish(repos, 'nope')).resolves.toBeUndefined()
  })
})
