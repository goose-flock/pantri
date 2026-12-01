// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from './helpers'
import { bulkAdd, finishTrip } from '../../service/kitchen'

describe('items.add combine', () => {
  it("'max' keeps the larger amount", async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    const r = await repos.items.add(l.id, { name: 'milk', qty: 2, unit: 'l' }, { combine: 'max' })
    expect(r.merged).toBe(true)
    expect(r.item).toMatchObject({ qty: 2, unit: 'l' })
    expect(await repos.items.forList(l.id)).toHaveLength(1)
  })
  it('1 L and 500 ml with max stays 1 L', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    const r = await repos.items.add(l.id, { name: 'milk', qty: 500, unit: 'ml' }, { combine: 'max' })
    expect(r.item).toMatchObject({ qty: 1, unit: 'l' })
  })
  it('a smaller unit that is larger in amount wins and is tidied: 500 g onto 0.25 kg', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'flour', qty: 250, unit: 'g' })
    const r = await repos.items.add(l.id, { name: 'flour', qty: 1, unit: 'kg' }, { combine: 'max' })
    expect(r.item).toMatchObject({ qty: 1, unit: 'kg' })
  })
  it("'add' (and the default) sums: 1 kg + 500 g = 1.5 kg", async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'rice', qty: 1, unit: 'kg' })
    expect((await repos.items.add(l.id, { name: 'rice', qty: 500, unit: 'g' }, { combine: 'add' })).item).toMatchObject({ qty: 1.5, unit: 'kg' })
    expect((await repos.items.add(l.id, { name: 'rice', qty: 500, unit: 'g' })).item).toMatchObject({ qty: 2, unit: 'kg' })
  })
  it('units that do not combine make a new line, with either mode', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'parsley', qty: 2, unit: 'kg' })
    const r = await repos.items.add(l.id, { name: 'parsley', qty: 1, unit: 'bunch' }, { combine: 'max' })
    expect(r.merged).toBe(false)
    expect(await repos.items.forList(l.id)).toHaveLength(2)
  })
  it('a line with no amount takes the new amount; a new entry with no amount changes nothing', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'eggs' })
    expect((await repos.items.add(l.id, { name: 'eggs', qty: 12 }, { combine: 'max' })).item.qty).toBe(12)
    expect((await repos.items.add(l.id, { name: 'eggs' }, { combine: 'max' })).item.qty).toBe(12)
  })
})

describe('bulkAdd options', () => {
  it('combine and skip are indexed by parse position', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    await repos.items.add(l.id, { name: 'bread' })
    // entries: 0 milk 2 l, 1 bread, 2 eggs 12, 3 rice
    const r = await bulkAdd(repos, l.id, 'milk 2 l, bread, eggs 12, rice', { combine: ['max'], skip: [1] })
    expect(r.added.map((i) => i.name)).toEqual(['milk', 'eggs', 'rice'])
    const items = await repos.items.forList(l.id)
    expect(items.find((i) => i.name === 'milk')).toMatchObject({ qty: 2, unit: 'l' })
    expect(items.filter((i) => i.name === 'bread')).toHaveLength(1)
    expect(items).toHaveLength(4)
  })
  it("'add' on one entry and 'max' on another", async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    await repos.items.add(l.id, { name: 'oats', qty: 500, unit: 'g' })
    await bulkAdd(repos, l.id, 'milk 2 l, oats 500 g', { combine: ['add', 'max'] })
    const items = await repos.items.forList(l.id)
    expect(items.find((i) => i.name === 'milk')).toMatchObject({ qty: 3, unit: 'l' })
    expect(items.find((i) => i.name === 'oats')).toMatchObject({ qty: 500, unit: 'g' })
  })
  it('addedBy lands on every added row; the default is null', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await bulkAdd(repos, l.id, 'milk, eggs, bread', { addedBy: 'Ana' })
    expect((await repos.items.forList(l.id)).map((i) => i.addedBy)).toEqual(['Ana', 'Ana', 'Ana'])
    await bulkAdd(repos, l.id, 'rice')
    expect((await repos.items.forList(l.id)).find((i) => i.name === 'rice')?.addedBy).toBeNull()
  })
  it("Recpy's week text becomes four items with amount, unit and the note", async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await bulkAdd(repos, l.id, '500 g flour\n2 onions\n1 bunch parsley (optional)\nsalt')
    const items = await repos.items.forList(l.id)
    expect(items.map((i) => [i.name, i.qty, i.unit, i.note])).toEqual([
      ['flour', 500, 'g', null],
      ['onions', 2, null, null],
      ['parsley', 1, 'bunch', 'optional'],
      ['salt', null, null, null],
    ])
  })
})

describe('finishTrip stock option', () => {
  it('stock: false writes no stock rows; the default still does', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = (await repos.items.add(l.id, { name: 'milk', qty: 2, unit: 'l' })).item
    await repos.items.setChecked(a.id, true)
    const r = await finishTrip(repos, l.id, { stock: false })
    expect(r).toMatchObject({ stocked: 0, cleared: 1 })
    expect(await repos.stock.all()).toHaveLength(0)

    const b = (await repos.items.add(l.id, { name: 'eggs', qty: 6 })).item
    await repos.items.setChecked(b.id, true)
    expect((await finishTrip(repos, l.id)).stocked).toBe(1)
    expect(await repos.stock.all()).toHaveLength(1)
  })
})

describe('move to another list is add + remove', () => {
  it('leaves a tombstone on the source list so a shared list sees the removal', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'A' })
    const b = await repos.lists.create({ name: 'B' })
    const it = (await repos.items.add(a.id, { name: 'tahini', qty: 1, unit: 'jar', note: 'sesame' })).item
    const copy = (await repos.items.add(b.id, { name: it.name, qty: it.qty, unit: it.unit, note: it.note, aisle: it.aisle })).item
    await repos.items.remove(it.id)
    const rows = await repos.items.rows(a.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: it.id, deleted: 1 })
    expect((await repos.items.forList(a.id))).toHaveLength(0)
    expect(copy).toMatchObject({ listId: b.id, name: 'tahini', qty: 1, unit: 'jar', note: 'sesame' })
  })
})

describe('items.add mergeSource', () => {
  it('merges only into open lines with that source_ref, keeping the larger amount', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    const a = await repos.items.add(l.id, { name: 'milk', qty: 2, unit: 'l', sourceRef: 'src:1' }, { mergeSource: 'src:1' })
    expect(a.merged).toBe(false) // the typed line has another source: a new line beside it
    const b = await repos.items.add(l.id, { name: 'milk', qty: 3, unit: 'l', sourceRef: 'src:1' }, { mergeSource: 'src:1' })
    expect(b).toMatchObject({ merged: true, item: { id: a.item.id, qty: 3 } })
    const c = await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l', sourceRef: 'src:1' }, { mergeSource: 'src:1' })
    expect(c.item.qty).toBe(3) // never lowered
    expect((await repos.items.forList(l.id)).map((i) => i.qty)).toEqual([1, 3])
  })
  it('does not merge into a ticked line or into another source', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = await repos.items.add(l.id, { name: 'rice', qty: 1, unit: 'kg', sourceRef: 'src:1' })
    await repos.items.setChecked(a.item.id, true)
    expect((await repos.items.add(l.id, { name: 'rice', qty: 2, unit: 'kg', sourceRef: 'src:1' }, { mergeSource: 'src:1' })).merged).toBe(false)
    expect((await repos.items.add(l.id, { name: 'rice', qty: 2, unit: 'kg', sourceRef: 'src:2' }, { mergeSource: 'src:2' })).merged).toBe(false)
  })
  it('addMany passes it through', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.addMany(l.id, [{ name: 'oats', qty: 500, unit: 'g', sourceRef: 's' }], { mergeSource: 's' })
    const r = await repos.items.addMany(l.id, [{ name: 'oats', qty: 750, unit: 'g', sourceRef: 's' }], { mergeSource: 's' })
    expect(r[0]).toMatchObject({ merged: true, item: { qty: 750 } })
  })
})
