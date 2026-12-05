// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { finishShop, undoFinish } from '../trip'
import { loadPantry, removeStock, saveStock, stockToList } from '../pantry'

const TODAY = '2026-12-05'
const FORM = { amount: '', status: 'have' as const, place: null, bestBefore: null }

async function shop() {
  const c = await setup()
  const list = await c.repos.lists.create({ name: 'Weekly' })
  return { ...c, list }
}

describe('running low to the list', () => {
  it('one step puts the item on the list with its amount; the pantry then shows it as on the list', async () => {
    const { repos, list } = await shop()
    await repos.stock.upsertByName({ name: 'Eggs', status: 'need', qty: 6, aisle: 'dairy_eggs' })
    await repos.stock.upsertByName({ name: 'Olive oil', status: 'need', aisle: 'pantry' })
    let v = await loadPantry(repos, list.id, TODAY)
    expect(v.low.map((r) => [r.stock.name, r.onList])).toEqual([['Eggs', false], ['Olive oil', false]])

    const item = await stockToList(repos, list.id, v.low[0].stock.id)
    expect(item).toMatchObject({ name: 'Eggs', qty: 6, aisle: 'dairy_eggs', sourceApp: 'stock' })
    expect((await repos.items.forList(list.id)).map((i) => i.name)).toEqual(['Eggs'])
    v = await loadPantry(repos, list.id, TODAY)
    expect(v.low.map((r) => [r.stock.name, r.onList])).toEqual([['Eggs', true], ['Olive oil', false]])

    // a second tap does not double the line
    await stockToList(repos, list.id, v.low[0].stock.id)
    expect(await repos.items.forList(list.id)).toHaveLength(1)
  })
})

describe('finishing a shop moves what was bought into Have', () => {
  it('creates Have rows, adds to an existing amount, and restarts a running-low row without its old date', async () => {
    const { repos, list } = await shop()
    await repos.stock.upsertByName({ name: 'rice', status: 'have', qty: 500, unit: 'g', aisle: 'pantry' })
    await repos.stock.upsertByName({ name: 'milk', status: 'need', qty: 1, unit: 'l', aisle: 'dairy_eggs', bestBefore: '2026-12-01' })
    const add = async (name: string, qty?: number, unit?: string) => (await repos.items.add(list.id, { name, qty, unit })).item
    for (const i of [await add('rice', 1, 'kg'), await add('milk', 2, 'l'), await add('yoghurt', 4), await add('flour')]) await repos.items.setChecked(i.id, true)
    await add('tea') // not ticked: stays on the list, is not stocked

    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk: null, deviceName: null })
    expect(r.stocked).toBe(4)
    const all = Object.fromEntries((await repos.stock.all()).map((s) => [s.name, s]))
    expect(all.rice).toMatchObject({ status: 'have', qty: 1.5, unit: 'kg' })
    expect(all.milk).toMatchObject({ status: 'have', qty: 2, unit: 'l', bestBefore: null })
    expect(all.yoghurt).toMatchObject({ status: 'have', qty: 4 })
    expect(all.flour).toMatchObject({ status: 'have', qty: null })
    expect(all.tea).toBeUndefined()

    const v = await loadPantry(repos, list.id, TODAY)
    expect(v.low).toEqual([])
    expect(v.have.flatMap((g) => g.items.map((s) => s.name)).sort()).toEqual(['flour', 'milk', 'rice', 'yoghurt'])
  })

  it('Undo puts the pantry back as it was', async () => {
    const { repos, list } = await shop()
    await repos.stock.upsertByName({ name: 'milk', status: 'need', qty: 1, unit: 'l', aisle: 'dairy_eggs', bestBefore: '2026-12-01' })
    for (const n of ['milk', 'bread']) await repos.items.setChecked((await repos.items.add(list.id, { name: n })).item.id, true)
    const r = await finishShop(repos, list.id, { unavailable: 'keep', walk: null, deviceName: null })
    expect((await repos.stock.all()).map((s) => s.name).sort()).toEqual(['bread', 'milk'])
    await undoFinish(repos, r.tripId)
    const all = await repos.stock.all()
    expect(all.map((s) => s.name)).toEqual(['milk'])
    expect(all[0]).toMatchObject({ status: 'need', qty: 1, unit: 'l', bestBefore: '2026-12-01' })
  })
})

describe('adding, editing and removing a stock item', () => {
  it('adds with an amount, a state and a date, and puts it where its place says', async () => {
    const { repos, list } = await shop()
    const a = await saveStock(repos, { ...FORM, name: '  greek yoghurt ', amount: '500 g', bestBefore: '2026-12-06' }, null)
    expect(a).toMatchObject({ name: 'greek yoghurt', qty: 500, unit: 'g', bestBefore: '2026-12-06', status: 'have' })
    const b = await saveStock(repos, { ...FORM, name: 'ice cream', place: 'freezer' }, null)
    expect(b.aisle).toBe('frozen')
    const v = await loadPantry(repos, list.id, TODAY)
    expect(v.useSoon.map((r) => [r.stock.name, r.days])).toEqual([['greek yoghurt', 1]])
  })
  it('refuses a name that is already in the pantry', async () => {
    const { repos } = await shop()
    await saveStock(repos, { ...FORM, name: 'rice' }, null)
    await expect(saveStock(repos, { ...FORM, name: 'Rice' }, null)).rejects.toThrow('exists')
  })
  it('edits name, amount, state, place and date; clearing the date clears it', async () => {
    const { repos } = await shop()
    const s = await saveStock(repos, { ...FORM, name: 'spinach', bestBefore: '2026-12-07' }, null)
    const e = await saveStock(repos, { name: 'baby spinach', amount: '200 g', status: 'soon', place: 'fridge', bestBefore: null }, s.id)
    expect(e).toMatchObject({ id: s.id, name: 'baby spinach', qty: 200, unit: 'g', status: 'soon', bestBefore: null })
    const m = await saveStock(repos, { name: 'baby spinach', amount: '', status: 'have', place: 'cupboard', bestBefore: null }, s.id)
    expect(m.aisle).toBe('pantry')
    expect(m.qty).toBeNull()
  })
  it('removes, and Undo brings it back', async () => {
    const { repos } = await shop()
    const s = await saveStock(repos, { ...FORM, name: 'rice' }, null)
    const undo = await removeStock(repos, s.id)
    expect(await repos.stock.all()).toEqual([])
    await undo!()
    expect((await repos.stock.all()).map((x) => x.name)).toEqual(['rice'])
    expect(await removeStock(repos, 'nope')).toBeNull()
  })
})
