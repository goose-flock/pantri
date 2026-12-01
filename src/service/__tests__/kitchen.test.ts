// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { applyTemplate, bulkAdd, exportList, finishTrip, listView, needsToList, receiveHandoff, saveListAsTemplate } from '../kitchen'
import { encodeHandoffFragment } from '../../domain/handoff'

const recipeEvent = (o: Record<string, unknown> = {}) => ({
  v: 1, id: 'evt-1', type: 'recpy.shopping_list', source: 'recpy', issuedAt: 1, listId: null,
  recipe: { id: 'r1', title: 'Carbonara', servings: 4 },
  items: [{ name: 'spaghetti', qty: 400, unit: 'g' }, { name: 'eggs', qty: 4 }, { name: 'pecorino', qty: 100, unit: 'g' }, { name: 'black pepper' }],
  ...o,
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
    expect(res).toEqual({ stocked: 2, cleared: 2, removedUnavailable: 0 })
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

describe('receiveHandoff (Recpy)', () => {
  it('creates a list named after the recipe and adds everything when stock is empty', async () => {
    const { repos } = await setup()
    const out = await receiveHandoff(repos, recipeEvent())
    expect(out.ok).toBe(true)
    expect(out.added.map((a) => a.name)).toEqual(['spaghetti', 'eggs', 'pecorino', 'black pepper'])
    const list = (await repos.lists.get(out.listId!))!
    expect(list.name).toBe('Carbonara')
    const items = await repos.items.forList(list.id)
    expect(items.find((i) => i.name === 'eggs')).toMatchObject({ aisle: 'dairy_eggs', sourceApp: 'recpy', sourceRef: 'r1', sourceTitle: 'Carbonara' })
    expect(items.find((i) => i.name === 'black pepper')?.aisle).toBe('spices_sauces')
  })
  it('subtracts pantry stock: covered items are left off, shortfalls reduced, use-soon reported', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'black pepper', status: 'have' })
    await repos.stock.upsertByName({ name: 'Eggs', status: 'soon', qty: 6 })
    await repos.stock.upsertByName({ name: 'spaghetti', status: 'have', qty: 0.25, unit: 'kg' })
    await repos.stock.upsertByName({ name: 'pecorino', status: 'have', qty: 2, unit: 'pack' })
    const l = await repos.lists.create({ name: 'Mine' })
    const out = await receiveHandoff(repos, recipeEvent(), { defaultListId: l.id })
    expect(out.listId).toBe(l.id)
    expect(out.covered.sort()).toEqual(['black pepper', 'eggs'])
    expect(out.usesSoon).toEqual(['Eggs'])
    expect(out.uncertain).toEqual(['pecorino'])
    const items = await repos.items.forList(l.id)
    expect(items.map((i) => i.name).sort()).toEqual(['pecorino', 'spaghetti'])
    expect(items.find((i) => i.name === 'spaghetti')).toMatchObject({ qty: 150, unit: 'g' })
    expect(items.find((i) => i.name === 'pecorino')?.note).toContain('check stock')
  })
  it('subtractStock:false adds everything', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'eggs', status: 'have' })
    const out = await receiveHandoff(repos, recipeEvent({ subtractStock: false }))
    expect(out.added).toHaveLength(4)
    expect(out.covered).toEqual([])
  })
  it('is idempotent per event id', async () => {
    const { repos } = await setup()
    const first = await receiveHandoff(repos, recipeEvent())
    const second = await receiveHandoff(repos, recipeEvent())
    expect(second.duplicate).toBe(true)
    expect(second.listId).toBe(first.listId)
    expect(second.added).toEqual(first.added)
    expect(await repos.items.forList(first.listId!)).toHaveLength(4)
    expect(await repos.lists.all()).toHaveLength(1)
    // A new id for the same recipe is a new delivery and adds amounts.
    const third = await receiveHandoff(repos, recipeEvent({ id: 'evt-2', listId: first.listId }))
    expect(third.duplicate).toBeUndefined()
    expect((await repos.items.forList(first.listId!)).find((i) => i.name === 'spaghetti')?.qty).toBe(800)
  })
  it('falls back from a missing target list and rejects bad events without side effects', async () => {
    const { repos } = await setup()
    const out = await receiveHandoff(repos, recipeEvent({ listId: 'gone' }))
    expect(out.ok).toBe(true)
    expect(await repos.lists.all()).toHaveLength(1)
    const bad = await receiveHandoff(repos, { v: 1, id: 'x', type: 'nope' })
    expect(bad.ok).toBe(false)
    expect(bad.error).toBeTruthy()
    expect(await repos.lists.all()).toHaveLength(1)
    expect(await repos.db.get('SELECT * FROM handoff_log WHERE id=?', ['x'])).toBeNull()
  })
  it('works with a legacy v1 deep-link payload', async () => {
    const { repos } = await setup()
    const frag = encodeHandoffFragment({
      v: 1, id: 'g1', type: 'recpy.add_to_pantri', source: 'goosie', conversationId: 'c', issuedAt: 1,
      payload: { recipeId: 'r', recipeTitle: 'Soup', servings: 2, originalServings: 2, items: [{ name: 'leeks', qty: 2 }] },
    })
    const { decodeHandoffFragment } = await import('../../domain/handoff')
    const d = decodeHandoffFragment(frag)
    expect(d.ok).toBe(true)
    if (!d.ok) return
    const out = await receiveHandoff(repos, d.event)
    expect(out.added).toEqual([{ name: 'leeks', qty: 2, unit: null }])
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

describe('receiveHandoff: plan lines are carried through', () => {
  it('the "check stock" note lands on the uncertain line, not on a same-named one', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'flour', status: 'have', qty: 2, unit: 'can' })
    const evt = recipeEvent({
      id: 'evt-dup',
      items: [{ name: 'flour', qty: 500, unit: 'g' }, { name: 'flour', qty: 1, unit: 'can' }],
      subtractStock: true,
    })
    const out = await receiveHandoff(repos, evt)
    const items = await repos.items.forList(out.listId!)
    const g = items.find((i) => i.unit === 'g')!
    expect(g.note).toContain('check stock') // 500 g vs 2 cans: cannot compare
    const stockedCan = items.find((i) => i.unit === 'can')
    expect(stockedCan?.note ?? '').not.toContain('check stock')
  })
  it('unknown recipe units become text, not counts', async () => {
    const { repos } = await setup()
    const out = await receiveHandoff(repos, recipeEvent({ id: 'evt-u', items: [{ name: 'thyme', qty: 3, unit: 'sprinkles' }, { name: 'thyme', qty: 2 }] }))
    const items = await repos.items.forList(out.listId!)
    expect(items.some((i) => i.qty === 5)).toBe(false)
  })
})
