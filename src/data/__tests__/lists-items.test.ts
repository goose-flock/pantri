// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from './helpers'

describe('lists', () => {
  it('creates, orders, updates, archives and soft-deletes with items', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'Weekly', icon: '🛒' })
    const b = await repos.lists.create({ name: '  ' })
    expect(b.name).toBe('List')
    expect((await repos.lists.all()).map((l) => l.id)).toEqual([a.id, b.id])
    await repos.lists.reorder([b.id, a.id])
    expect((await repos.lists.all()).map((l) => l.id)).toEqual([b.id, a.id])
    expect((await repos.lists.update(a.id, { name: 'Big shop', dueAt: 5 }))?.name).toBe('Big shop')
    expect(await repos.lists.update('nope', { name: 'x' })).toBeNull()
    await repos.items.add(a.id, { name: 'milk' })
    await repos.lists.update(b.id, { archived: true })
    expect((await repos.lists.all()).map((l) => l.id)).toEqual([a.id])
    expect((await repos.lists.all({ archived: true })).map((l) => l.id)).toEqual([b.id])
    expect(await repos.lists.remove(a.id)).toBe(true)
    expect(await repos.lists.get(a.id)).toBeNull()
    expect(await repos.items.forList(a.id)).toEqual([])
    expect(await repos.lists.remove(a.id)).toBe(false)
  })
})

describe('items', () => {
  it('adds with auto aisle, normalised name and position', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: '  Cherry   Tomatoes ', qty: 500, unit: 'grams' })
    expect(item).toMatchObject({ name: 'Cherry Tomatoes', normalizedName: 'cherry tomato', aisle: 'produce', qty: 500, unit: 'g', position: 0, checked: false })
    const b = await repos.items.add(l.id, { name: 'bread' })
    expect(b.item.position).toBe(1)
    expect(b.item.aisle).toBe('bakery')
    await expect(repos.items.add(l.id, { name: '   ' })).rejects.toThrow()
  })
  it('sanitises quantity and unit input', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: 'thing', qty: -3, unit: 'bananas' })
    expect(item.qty).toBeNull()
    expect(item.unit).toBeNull()
    expect((await repos.items.add(l.id, { name: 'x2', qty: Infinity })).item.qty).toBeNull()
  })
  it('merges the same open item (quantities added, units combined) and keeps separate lines for incompatible units', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'flour', qty: 500, unit: 'g' })
    const r = await repos.items.add(l.id, { name: 'flour', qty: 1, unit: 'kg' })
    expect(r.item.qty).toBe(1.5)
    expect(r.item.unit).toBe('kg')
    const other = await repos.items.add(l.id, { name: 'flour', qty: 2, unit: 'can' })
    expect(other.merged).toBe(false)
    expect(await repos.items.forList(l.id)).toHaveLength(2)
  })
  it('does not merge into a ticked line, and merge:false always adds', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = await repos.items.add(l.id, { name: 'milk' })
    await repos.items.setChecked(a.item.id, true)
    expect((await repos.items.add(l.id, { name: 'milk' })).merged).toBe(false)
    expect((await repos.items.add(l.id, { name: 'milk' }, { merge: false })).merged).toBe(false)
    expect(await repos.items.forList(l.id)).toHaveLength(3)
  })
  it('ticking stamps the state clock and clears not-here; unavailable unticks', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: 'milk' })
    const ticked = await repos.items.setChecked(item.id, true, 'phone')
    expect(ticked).toMatchObject({ checked: true, unavailable: false, checkedBy: 'phone' })
    expect(ticked!.checkedAt).toBeGreaterThan(item.updatedAt)
    const gone = await repos.items.setUnavailable(item.id, true)
    expect(gone).toMatchObject({ checked: false, unavailable: true })
    expect((await repos.items.setChecked(item.id, true))?.unavailable).toBe(false)
    expect((await repos.items.setChecked(item.id, false))?.checked).toBe(false)
    expect(await repos.items.setChecked('nope', true)).toBeNull()
  })
  it('edits: renaming re-categorises unless an aisle is given', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: 'milk' })
    expect((await repos.items.update(item.id, { name: 'bread' }))?.aisle).toBe('bakery')
    expect((await repos.items.update(item.id, { name: 'milk', aisle: 'pantry' }))?.aisle).toBe('pantry')
    expect(await repos.items.update(item.id, { name: '  ' })).toBeNull()
    expect((await repos.items.update(item.id, { note: ' semi ', priceCents: 129, qty: 2, unit: 'l' }))).toMatchObject({ note: 'semi', priceCents: 129, qty: 2, unit: 'l' })
  })
  it('moving an item to another aisle teaches the categoriser', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: 'oat milk' })
    expect(item.aisle).toBe('dairy_eggs')
    await repos.items.setAisle(item.id, 'beverages')
    expect((await repos.items.add(l.id, { name: 'Oat Milks' }, { merge: false })).item.aisle).toBe('beverages')
    const { item: other } = await repos.items.add(l.id, { name: 'cheese' })
    await repos.items.setAisle(other.id, 'deli', { learn: false })
    expect((await repos.items.add(l.id, { name: 'cheese' }, { merge: false })).item.aisle).toBe('dairy_eggs')
  })
  it('removes, clears ticked, moves and reorders', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'A' })
    const b = await repos.lists.create({ name: 'B' })
    const i1 = (await repos.items.add(a.id, { name: 'one' })).item
    const i2 = (await repos.items.add(a.id, { name: 'two' })).item
    const i3 = (await repos.items.add(a.id, { name: 'three' })).item
    await repos.items.setChecked(i1.id, true)
    expect(await repos.items.clearChecked(a.id)).toBe(1)
    expect(await repos.items.remove(i2.id)).toBe(true)
    expect(await repos.items.remove(i2.id)).toBe(false)
    expect((await repos.items.move(i3.id, b.id))?.listId).toBe(b.id)
    const x = (await repos.items.add(b.id, { name: 'x' })).item
    await repos.items.reorder(b.id, [x.id, i3.id])
    expect((await repos.items.forList(b.id)).map((i) => i.name)).toEqual(['x', 'three'])
  })
  it('forList can hide ticked items; search finds by name across lists', async () => {
    const { repos } = await setup()
    const a = await repos.lists.create({ name: 'A' })
    const b = await repos.lists.create({ name: 'B' })
    const m = (await repos.items.add(a.id, { name: 'Whole milk' })).item
    await repos.items.add(b.id, { name: 'oat milk' })
    await repos.items.add(a.id, { name: 'bread' })
    await repos.items.setChecked(m.id, true)
    expect(await repos.items.forList(a.id, { includeChecked: false })).toHaveLength(1)
    expect((await repos.items.search('milks')).map((i) => i.name).sort()).toEqual(['Whole milk', 'oat milk'])
    expect((await repos.items.search('milk', { listId: b.id })).map((i) => i.name)).toEqual(['oat milk'])
    expect(await repos.items.search('')).toEqual([])
    expect(await repos.items.search('100%_')).toEqual([]) // LIKE wildcards are escaped
  })
  it('addMany is atomic', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await expect(repos.items.addMany(l.id, [{ name: 'ok' }, { name: ' ' }])).rejects.toThrow()
    expect(await repos.items.forList(l.id)).toEqual([])
  })
  it('stores source and price', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const { item } = await repos.items.add(l.id, { name: 'pasta', priceCents: 189, sourceApp: 'recpy', sourceRef: 'r1', sourceTitle: 'Carbonara' })
    expect(item).toMatchObject({ priceCents: 189, sourceApp: 'recpy', sourceRef: 'r1', sourceTitle: 'Carbonara' })
  })
})

describe('non-Latin names and unknown units', () => {
  it('different non-Latin items stay separate lines; the same name still merges', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: 'молоко' })
    const r = await repos.items.add(l.id, { name: 'хлеб' })
    expect(r.merged).toBe(false)
    expect((await repos.items.add(l.id, { name: 'Хлеб' })).merged).toBe(true)
    expect(await repos.items.forList(l.id)).toHaveLength(2)
  })
  it('a name with no letters never merges', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    await repos.items.add(l.id, { name: '🍎' })
    expect((await repos.items.add(l.id, { name: '🍌' })).merged).toBe(false)
  })
  it('an unknown unit is never turned into a plain count', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = (await repos.items.add(l.id, { name: 'thyme', qty: 2, unit: 'bundle-ish' })).item
    expect(a).toMatchObject({ qty: null, unit: null })
    expect(a.note).toContain('2 bundle-ish')
    const b = await repos.items.add(l.id, { name: 'thyme', qty: 3 })
    expect(b.item.qty).toBe(3) // not 5
  })
  it('editing to an unknown unit drops the amount too', async () => {
    const { repos } = await setup()
    const l = await repos.lists.create({ name: 'L' })
    const a = (await repos.items.add(l.id, { name: 'salt', qty: 2 })).item
    const u = await repos.items.update(a.id, { unit: 'smidgen' })
    expect(u).toMatchObject({ qty: null, unit: null })
  })
})
