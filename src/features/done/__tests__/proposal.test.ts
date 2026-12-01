// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { TripTick } from '../../../data/types'
import { walkOrderProposal } from '../proposal'

const MIN = 60_000
const T0 = 1_700_000_000_000
type Phone = Awaited<ReturnType<typeof setup>>

function ticks(aisles: string[]): TripTick[] {
  return aisles.flatMap((a, k) => [0, 1].map((j) => ({ itemId: `i${a}${j}`, key: `${a}${j}`, name: `${a} ${j}`, aisle: a, qty: null, unit: null, at: T0 + (k * 7 + j) * MIN })))
}

async function addTrip(p: Phone, storeId: string | null, finishedAt: number, aisles: string[], over: { walk?: boolean } = {}) {
  const t = ticks(aisles)
  return p.repos.trips.add({ listId: 'l1', storeId, startedAt: T0, finishedAt, walk: over.walk ?? true, openAtStart: t.length, ticks: t })
}

const WALKED = ['produce', 'pantry', 'household', 'frozen']

describe('walkOrderProposal', () => {
  it('offers the order after two clean walks that agree, with the sentence and the span', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Corner Market' })
    await addTrip(p, store.id, 1000, WALKED)
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    const r = (await walkOrderProposal(p.repos, t2.id))!
    expect(r.storeId).toBe(store.id)
    expect(r.storeName).toBe('Corner Market')
    expect(r.walksUsed).toBe(2)
    expect(r.order.indexOf('household')).toBeLessThan(r.order.indexOf('frozen'))
    expect(r.sentence).toEqual({ first: 'Pantry', before: 'Frozen' })
    // the span starts one aisle before the first change (bakery... deli, meat, dairy are unchanged: skip counts them)
    expect(r.span.skip).toBe(4)
    expect(r.span.was[0]).toBe('dairy_eggs')
    expect(r.span.was[1]).toBe('frozen')
    expect(r.span.now[1]).toBe('pantry')
  })

  it('uses the store labels in the sentence', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Market' })
    await p.repos.stores.setLabel(store.id, 'pantry', 'Aisle 9: tins')
    await addTrip(p, store.id, 1000, WALKED)
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    expect((await walkOrderProposal(p.repos, t2.id))?.sentence.first).toBe('Aisle 9: tins')
  })

  it('has nothing to offer after one walk, without a store, for a trip that was not a walk, or for an older trip', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Market' })
    const t1 = await addTrip(p, store.id, 1000, WALKED)
    expect(await walkOrderProposal(p.repos, t1.id)).toBeNull()
    const noStore = await addTrip(p, null, 1500, WALKED)
    expect(await walkOrderProposal(p.repos, noStore.id)).toBeNull()
    const batch = await addTrip(p, store.id, 1800, WALKED, { walk: false })
    expect(await walkOrderProposal(p.repos, batch.id)).toBeNull()
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    await addTrip(p, store.id, 3000, WALKED)
    expect(await walkOrderProposal(p.repos, t2.id)).toBeNull() // not the newest clean walk any more
    expect(await walkOrderProposal(p.repos, 'nope')).toBeNull()
  })

  it('only counts walks at the same store', async () => {
    const p = await setup()
    const a = await p.repos.stores.create({ name: 'A' })
    const b = await p.repos.stores.create({ name: 'B' })
    await addTrip(p, a.id, 1000, WALKED)
    const t2 = await addTrip(p, b.id, 2000, WALKED)
    expect(await walkOrderProposal(p.repos, t2.id)).toBeNull()
  })

  it('is not offered again once answered, and a kept order is not proposed again', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Market' })
    await addTrip(p, store.id, 1000, WALKED)
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    expect(await walkOrderProposal(p.repos, t2.id)).not.toBeNull()
    await p.repos.trips.setDecision(t2.id, 'kept')
    expect(await walkOrderProposal(p.repos, t2.id)).toBeNull()
    // the next walk would give the same order from the same three walks: declined, so quiet
    const t3 = await addTrip(p, store.id, 3000, WALKED)
    expect(await walkOrderProposal(p.repos, t3.id)).toBeNull()
  })

  it('a different walk after a declined one is offered', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Market' })
    await addTrip(p, store.id, 1000, WALKED)
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    await p.repos.trips.setDecision(t2.id, 'kept')
    const other = ['bakery', 'beverages', 'snacks', 'frozen']
    await addTrip(p, store.id, 2500, other)
    const t4 = await addTrip(p, store.id, 3000, other)
    expect(await walkOrderProposal(p.repos, t4.id)).not.toBeNull()
  })

  it('after the order was saved the same walks propose nothing', async () => {
    const p = await setup()
    const store = await p.repos.stores.create({ name: 'Market' })
    await addTrip(p, store.id, 1000, WALKED)
    const t2 = await addTrip(p, store.id, 2000, WALKED)
    const r = (await walkOrderProposal(p.repos, t2.id))!
    await p.repos.stores.setAisleOrder(store.id, r.order)
    await p.repos.trips.setDecision(t2.id, 'saved')
    const t3 = await addTrip(p, store.id, 3000, WALKED)
    expect(await walkOrderProposal(p.repos, t3.id)).toBeNull()
  })
})
