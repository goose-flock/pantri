// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { applyTemplate, bulkAdd, exportList, finishTrip, listView, needsToList, applyAddItems, saveListAsTemplate } from '../kitchen'
import { buildActionApply, type ActionApplyEvent, type PantriAddItemsInput } from '@goose/flock-events'
import { DEFAULT_AISLE_ORDER } from '../../domain/categories'

const apply = (o: Partial<PantriAddItemsInput> = {}, id = 'evt-1'): ActionApplyEvent<PantriAddItemsInput> =>
  buildActionApply<PantriAddItemsInput>({
    action: 'pantri.add_items',
    source: 'recpy',
    issuedAt: 1,
    id,
    input: {
      listId: null,
      recipe: { id: 'r1', title: 'Carbonara', servings: 4 },
      items: [
        { name: 'spaghetti', qty: 400, unit: 'g' },
        { name: 'eggs', qty: 4, unit: null },
        { name: 'pecorino', qty: 100, unit: 'g' },
        { name: 'black pepper', qty: null, unit: null },
      ],
      subtractStock: false,
      ...o,
    },
  })

describe('bulkAdd', () => {
  it('adds the brief example with categories, merges repeats and honours markers', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const r = await bulkAdd(repos, l.id, '2 kg rice, milk x2, eggs\nmilk\n- [x] bread\nDairy:\ncheddar\n???')
    expect(r.added.map((i) => [i.name, i.qty, i.unit])).toEqual([
      ['rice', 2, 'kg'], ['milk', 2, null], ['eggs', null, null], ['milk', 2, null], ['bread', null, null], ['cheddar', null, null],
    ])
    expect(r.merged).toBe(1)
    expect(r.skipped).toEqual(['???'])
    const items = await repos.items.forList(l.id)
    expect(items).toHaveLength(5)
    expect(items.find((i) => i.name === 'bread')).toMatchObject({ checked: true, aisle: 'bakery' })
    expect(items.find((i) => i.name === 'rice')?.aisle).toBe('pantry')
    expect(items.find((i) => i.name === 'cheddar')?.aisle).toBe('dairy_eggs')
  })
  it('an aisle header beats the categoriser', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await bulkAdd(repos, l.id, 'Household:\nmilk')
    expect((await repos.items.forList(l.id))[0].aisle).toBe('household')
  })
})

describe('templates', () => {
  it('saves a list as a template and applies it to another list', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'A' })
    const b = await repos.lists.create({ name: 'B' })
    await bulkAdd(repos, a.id, '2 l milk, bread, eggs')
    const t = await saveListAsTemplate(repos, a.id, 'Basics')
    expect(t.items).toHaveLength(3)
    const added = await applyTemplate(repos, t.id, b.id)
    expect(added?.map((i) => i.name)).toEqual(['milk', 'bread', 'eggs'])
    expect(added?.[0]).toMatchObject({ qty: 2, unit: 'l', sourceApp: 'template', sourceTitle: 'Basics' })
    expect((await applyTemplate(repos, t.id, b.id))?.[0].qty).toBe(4) // applying twice adds amounts
    expect(await applyTemplate(repos, 'nope', b.id)).toBeNull()
  })
})

describe('stock and the list', () => {
  it('puts "need" stock on the list once, then a finished trip stocks what was bought', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.stock.upsertByName({ name: 'milk', status: 'need', qty: 2, unit: 'l' })
    await repos.stock.upsertByName({ name: 'rice', status: 'have' })
    const added = await needsToList(repos, l.id)
    expect(added.map((i) => i.name)).toEqual(['milk'])
    expect(added[0]).toMatchObject({ sourceApp: 'stock', qty: 2, unit: 'l' })
    expect(await needsToList(repos, l.id)).toEqual([]) // idempotent
    expect(await repos.items.forList(l.id)).toHaveLength(1)

    const extra = (await repos.items.add(l.id, { name: 'eggs', qty: 6 })).item
    const nope = (await repos.items.add(l.id, { name: 'saffron' })).item
    await repos.items.setChecked(added[0].id, true)
    await repos.items.setChecked(extra.id, true)
    await repos.items.setUnavailable(nope.id, true)
    const res = await finishTrip(repos, l.id)
    expect(res).toMatchObject({ stocked: 2, cleared: 2, removedUnavailable: 0 })
    expect(await repos.stock.byName('milk')).toMatchObject({ status: 'have', qty: 2, unit: 'l' })
    expect(await repos.stock.byName('eggs')).toMatchObject({ status: 'have', qty: 6 })
    expect(await repos.stock.byName('saffron')).toBeNull()
    expect((await repos.items.forList(l.id)).map((i) => i.name)).toEqual(['saffron'])
    expect(await needsToList(repos, l.id)).toEqual([]) // milk is no longer "need"
  })
  it('finishTrip can remove not-here items and keep ticked ones', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = (await repos.items.add(l.id, { name: 'a' })).item
    const b = (await repos.items.add(l.id, { name: 'b' })).item
    await repos.items.setChecked(a.id, true)
    await repos.items.setUnavailable(b.id, true)
    const res = await finishTrip(repos, l.id, { clearChecked: false, unavailable: 'remove' })
    expect(res).toMatchObject({ cleared: 0, removedUnavailable: 1 })
    expect((await repos.items.forList(l.id)).map((i) => i.name)).toEqual(['a'])
  })
})

describe('applyAddItems (pantri.add_items)', () => {
  it('adds to the current list by default, with source fields and categoriser aisles', async () => {
    const { repos } = await setup()
    const cur = await repos.lists.create({ name: 'Current' })
    const out = await applyAddItems(repos, apply(), { currentListId: cur.id })
    expect(out.ok).toBe(true)
    expect(out.listId).toBe(cur.id)
    expect(out.added.map((a) => a.name)).toEqual(['spaghetti', 'eggs', 'pecorino', 'black pepper'])
    const items = await repos.items.forList(cur.id)
    expect(items.find((i) => i.name === 'eggs')).toMatchObject({ aisle: 'dairy_eggs', sourceApp: 'recpy', sourceRef: 'r1', sourceTitle: 'Carbonara' })
    expect(items.find((i) => i.name === 'black pepper')?.aisle).toBe('spices_sauces')
    expect(await repos.lists.all()).toHaveLength(1)
  })
  it('honours listId when that list exists', async () => {
    const { repos } = await setup()
    const cur = await repos.lists.create({ name: 'Current' })
    const other = await repos.lists.create({ name: 'Other' })
    const out = await applyAddItems(repos, apply({ listId: other.id }), { currentListId: cur.id })
    expect(out.listId).toBe(other.id)
    expect(await repos.items.forList(cur.id)).toHaveLength(0)
    expect(await repos.items.forList(other.id)).toHaveLength(4)
  })
  it('falls back to the current list when listId is gone', async () => {
    const { repos } = await setup()
    const cur = await repos.lists.create({ name: 'Current' })
    const out = await applyAddItems(repos, apply({ listId: 'gone' }), { currentListId: cur.id })
    expect(out.listId).toBe(cur.id)
    expect(await repos.lists.all()).toHaveLength(1)
  })
  it('takes title over recipe title for the line, and the given aisle over the categoriser', async () => {
    const { repos } = await setup()
    const cur = await repos.lists.create({ name: 'Current' })
    await applyAddItems(repos, apply({ title: 'Week of 16 Nov', items: [{ name: 'eggs', qty: 4, unit: null, aisle: 'household' }] }), { currentListId: cur.id })
    expect((await repos.items.forList(cur.id))[0]).toMatchObject({ sourceTitle: 'Week of 16 Nov', aisle: 'household' })
  })
  it('subtracts pantry stock: covered items left off, shortfalls reduced, use-soon reported', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'black pepper', status: 'have' })
    await repos.stock.upsertByName({ name: 'Eggs', status: 'soon', qty: 6 })
    await repos.stock.upsertByName({ name: 'spaghetti', status: 'have', qty: 0.25, unit: 'kg' })
    await repos.stock.upsertByName({ name: 'pecorino', status: 'have', qty: 2, unit: 'pack' })
    const l = await repos.lists.create({ name: 'Mine' })
    const out = await applyAddItems(repos, apply({ subtractStock: true }), { currentListId: l.id })
    expect(out.covered.sort()).toEqual(['black pepper', 'eggs'])
    expect(out.usesSoon).toEqual(['Eggs'])
    expect(out.uncertain).toEqual(['pecorino'])
    const items = await repos.items.forList(l.id)
    expect(items.map((i) => i.name).sort()).toEqual(['pecorino', 'spaghetti'])
    expect(items.find((i) => i.name === 'spaghetti')).toMatchObject({ qty: 150, unit: 'g' })
    expect(items.find((i) => i.name === 'pecorino')?.note).toContain('check stock')
  })
  it('subtractStock false adds everything', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'eggs', status: 'have' })
    const l = await repos.lists.create({ name: 'Mine' })
    const out = await applyAddItems(repos, apply({ subtractStock: false }), { currentListId: l.id })
    expect(out.added).toHaveLength(4)
    expect(out.covered).toEqual([])
  })
  it('is a no-op for a repeated event id', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'Mine' })
    const first = await applyAddItems(repos, apply(), { currentListId: l.id })
    const second = await applyAddItems(repos, apply(), { currentListId: l.id })
    expect(second.duplicate).toBe(true)
    expect(second.listId).toBe(first.listId)
    expect(second.added).toEqual(first.added)
    expect(await repos.items.forList(l.id)).toHaveLength(4)
    // A new id without a sourceRef is a new delivery and adds amounts.
    await applyAddItems(repos, apply({}, 'evt-2'), { currentListId: l.id })
    expect((await repos.items.forList(l.id)).find((i) => i.name === 'spaghetti')?.qty).toBe(800)
  })
  it('a re-send with the same sourceRef updates only that source to the larger amount', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'Mine' })
    await repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l', sourceApp: 'manual' })
    const week = (qty: number, id: string) =>
      apply({ sourceRef: 'recpy:plan:p1', title: 'Week of 16 Nov', items: [{ name: 'milk', qty, unit: 'l' }, { name: 'flour', qty: 500, unit: 'g' }] }, id)
    const first = await applyAddItems(repos, week(2, 'w1'), { currentListId: l.id })
    expect(first.added).toHaveLength(2)
    let items = await repos.items.forList(l.id)
    // the typed milk is untouched and the week's milk is a second line
    expect(items.filter((i) => i.name === 'milk').map((i) => [i.qty, i.sourceRef])).toEqual([[1, null], [2, 'recpy:plan:p1']])
    const second = await applyAddItems(repos, week(3, 'w2'), { currentListId: l.id })
    expect(second.added.map((a) => a.name)).toEqual(['milk'])
    expect(second.unchanged).toBe(1)
    items = await repos.items.forList(l.id)
    expect(items.filter((i) => i.name === 'milk').map((i) => i.qty)).toEqual([1, 3])
    expect(items.find((i) => i.name === 'flour')?.qty).toBe(500)
    // a smaller amount never lowers a line
    await applyAddItems(repos, week(1, 'w3'), { currentListId: l.id })
    expect((await repos.items.forList(l.id)).filter((i) => i.name === 'milk').map((i) => i.qty)).toEqual([1, 3])
  })
  it('unknown units become text, not counts', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'Mine' })
    await applyAddItems(repos, apply({ items: [{ name: 'thyme', qty: 3, unit: 'sprinkles' }, { name: 'thyme', qty: 2, unit: null }] }, 'evt-u'), { currentListId: l.id })
    const items = await repos.items.forList(l.id)
    expect(items.some((i) => i.qty === 5)).toBe(false)
  })
  it('the "check stock" note lands on the uncertain line, not on a same-named one', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'flour', status: 'have', qty: 2, unit: 'can' })
    const l = await repos.lists.create({ name: 'Mine' })
    await applyAddItems(repos, apply({ subtractStock: true, items: [{ name: 'flour', qty: 500, unit: 'g' }, { name: 'flour', qty: 1, unit: 'can' }] }, 'evt-dup'), { currentListId: l.id })
    const items = await repos.items.forList(l.id)
    expect(items.find((i) => i.unit === 'g')!.note).toContain('check stock')
    expect(items.find((i) => i.unit === 'can')?.note ?? '').not.toContain('check stock')
  })
  it('comes out in aisle order through listView', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'Mine' })
    await applyAddItems(repos, apply({ items: [
      { name: 'milk', qty: 1, unit: 'l' }, { name: 'apples', qty: 6, unit: null }, { name: 'bread', qty: 1, unit: null }, { name: 'pasta', qty: 1, unit: 'kg' },
    ] }), { currentListId: l.id })
    const v = (await listView(repos, l.id))!
    const seen = v.open.map((g) => g.aisle)
    expect(seen).toEqual([...DEFAULT_AISLE_ORDER].filter((a) => seen.includes(a)))
    expect(seen[0]).toBe('produce')
  })
})

describe('listView and export', () => {
  it('groups open items in the store order and separates done and not-here', async () => {
    const { repos } = await setup()
    const s = await repos.stores.create({ name: 'Market' })
    await repos.stores.setAisleOrder(s.id, ['dairy_eggs', 'produce'])
    await repos.stores.setLabel(s.id, 'dairy_eggs', 'Chilled wall')
    const l = await repos.lists.create({ name: 'L', storeId: s.id })
    await bulkAdd(repos, l.id, 'apples, milk, saffron, bread')
    const items = await repos.items.forList(l.id)
    await repos.items.setChecked(items.find((i) => i.name === 'bread')!.id, true)
    await repos.items.setUnavailable(items.find((i) => i.name === 'saffron')!.id, true)
    const v = (await listView(repos, l.id))!
    expect(v.open.map((g) => g.aisle)).toEqual(['dairy_eggs', 'produce'])
    expect(v.unavailable.map((i) => i.name)).toEqual(['saffron'])
    expect(v.done.map((i) => i.name)).toEqual(['bread'])
    expect(v.labels).toEqual({ dairy_eggs: 'Chilled wall' })
    expect(await listView(repos, 'nope')).toBeNull()
  })
  it('exports CSV and text with the store order and labels', async () => {
    const { repos } = await setup()
    const s = await repos.stores.create({ name: 'Market' })
    await repos.stores.setAisleOrder(s.id, ['dairy_eggs'])
    await repos.stores.setLabel(s.id, 'dairy_eggs', 'Chilled wall')
    const l = await repos.lists.create({ name: 'Weekend', storeId: s.id })
    await bulkAdd(repos, l.id, 'apples, 2 l milk')
    const csv = (await exportList(repos, l.id, 'csv'))!
    expect(csv.split('\r\n')[1]).toBe('Chilled wall,milk,2,l,no,no,,,')
    const txt = (await exportList(repos, l.id, 'text'))!
    expect(txt).toBe('Weekend\n\nChilled wall:\n- [ ] 2 l milk\n\nProduce:\n- [ ] apples\n')
    expect(await exportList(repos, 'nope', 'csv')).toBeNull()
  })
})
