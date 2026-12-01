// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { AISLES, DEFAULT_AISLE_ORDER } from '../../domain/categories'
import { setup } from './helpers'

describe('stores and aisle order', () => {
  it('defaults to the generic order and lets the user reorder per store', async () => {
    const { repos } = await setup()
    const s = await repos.stores.create({ name: 'Corner Market', lat: 1.5, lng: 2.5 })
    expect(await repos.stores.aisleOrder(s.id)).toEqual([...DEFAULT_AISLE_ORDER])
    expect(await repos.stores.aisleOrder(null)).toEqual([...DEFAULT_AISLE_ORDER])
    const order = await repos.stores.setAisleOrder(s.id, ['bakery', 'dairy_eggs', 'produce'])
    expect(order.slice(0, 3)).toEqual(['bakery', 'dairy_eggs', 'produce'])
    expect(order.at(-1)).toBe('other')
    expect(order).toHaveLength(AISLES.length)
    expect(await repos.stores.aisleOrder(s.id)).toEqual(order)
  })
  it('keeps one order per store', async () => {
    const { repos } = await setup()
    const a = await repos.stores.create({ name: 'A' })
    const b = await repos.stores.create({ name: 'B' })
    await repos.stores.setAisleOrder(a.id, ['frozen'])
    expect((await repos.stores.aisleOrder(a.id))[0]).toBe('frozen')
    expect(await repos.stores.aisleOrder(b.id)).toEqual([...DEFAULT_AISLE_ORDER])
  })
  it('moves one aisle and keeps custom labels', async () => {
    const { repos } = await setup()
    const s = await repos.stores.create({ name: 'S' })
    await repos.stores.setLabel(s.id, 'pantry', 'Aisle 4: tins')
    const order = await repos.stores.moveAisle(s.id, 'frozen', 0)
    expect(order[0]).toBe('frozen')
    expect(order.filter((a) => a === 'frozen')).toHaveLength(1)
    expect(await repos.stores.labels(s.id)).toEqual({ pantry: 'Aisle 4: tins' })
    await repos.stores.setLabel(s.id, 'pantry', null)
    expect(await repos.stores.labels(s.id)).toEqual({})
    const clamped = await repos.stores.moveAisle(s.id, 'frozen', 999)
    expect(clamped.at(-2)).toBe('frozen') // before 'other', which always stays last
  })
  it('updating and deleting a store unlinks lists', async () => {
    const { repos } = await setup()
    const s = await repos.stores.create({ name: 'S' })
    const l = await repos.lists.create({ name: 'L', storeId: s.id })
    expect((await repos.stores.update(s.id, { name: 'Shop', lat: 1 }))).toMatchObject({ name: 'Shop', lat: 1 })
    await repos.stores.setAisleOrder(s.id, ['dairy_eggs'])
    expect(await repos.stores.remove(s.id)).toBe(true)
    expect((await repos.lists.get(l.id))?.storeId).toBeNull()
    expect(await repos.stores.get(s.id)).toBeNull()
    expect(await repos.stores.aisleOrder(s.id)).toEqual([...DEFAULT_AISLE_ORDER])
    expect(await repos.stores.remove(s.id)).toBe(false)
  })
})

describe('templates', () => {
  it('creates with categorised, de-duplicated lines and replaces items', async () => {
    const { repos } = await setup()
    const t = await repos.templates.create({
      name: 'Weekly basics',
      items: [{ name: 'milk', qty: 2, unit: 'l' }, { name: 'Milks' }, { name: 'bread' }, { name: ' ' }],
    })
    expect(t.items.map((i) => [i.name, i.aisle, i.qty, i.unit])).toEqual([['milk', 'dairy_eggs', 2, 'l'], ['bread', 'bakery', null, null]])
    expect(await repos.templates.setItems(t.id, [{ name: 'eggs' }])).toBe(true)
    expect((await repos.templates.get(t.id))!.items.map((i) => i.name)).toEqual(['eggs'])
    expect(await repos.templates.setItems('nope', [])).toBe(false)
    expect(await repos.templates.update(t.id, { name: 'Basics', icon: '🥛' })).toBe(true)
    expect((await repos.templates.all()).map((x) => x.name)).toEqual(['Basics'])
    expect(await repos.templates.remove(t.id)).toBe(true)
    expect(await repos.templates.get(t.id)).toBeNull()
    expect(await repos.templates.all()).toEqual([])
  })
})

describe('stock', () => {
  it('has unique names, defaults to have, and updates in place', async () => {
    const { repos } = await setup()
    const a = await repos.stock.upsertByName({ name: 'Lentils', qty: 500, unit: 'g' })
    expect(a).toMatchObject({ status: 'have', aisle: 'pantry', qty: 500, unit: 'g' })
    const b = await repos.stock.upsertByName({ name: 'lentil', status: 'soon' })
    expect(b.id).toBe(a.id)
    expect(b).toMatchObject({ status: 'soon', qty: 500, name: 'Lentils' }) // keeps untouched fields
    expect((await repos.stock.all())).toHaveLength(1)
    expect((await repos.stock.upsertByName({ name: 'lentils', qty: null })).qty).toBeNull()
    await expect(repos.stock.upsertByName({ name: ' ' })).rejects.toThrow()
  })
  it('moves between have / use soon / need and filters', async () => {
    const { repos } = await setup()
    const s = await repos.stock.upsertByName({ name: 'spinach' })
    expect((await repos.stock.setStatus(s.id, 'soon'))?.status).toBe('soon')
    expect((await repos.stock.setStatus(s.id, 'need'))?.status).toBe('need')
    expect(await repos.stock.setStatus(s.id, 'gone' as never)).toBeNull()
    expect((await repos.stock.all('need')).map((x) => x.name)).toEqual(['spinach'])
    expect(await repos.stock.all('have')).toEqual([])
    expect((await repos.stock.byName('Spinaches'))?.id).toBe(s.id)
  })
  it('removing frees the name', async () => {
    const { repos } = await setup()
    const s = await repos.stock.upsertByName({ name: 'rice' })
    expect(await repos.stock.remove(s.id)).toBe(true)
    expect(await repos.stock.byName('rice')).toBeNull()
    const again = await repos.stock.upsertByName({ name: 'rice' })
    expect(again.id).not.toBe(s.id)
  })
  it('finds what expires soon, including already expired', async () => {
    const { repos } = await setup()
    await repos.stock.upsertByName({ name: 'milk', bestBefore: '2026-11-05' })
    await repos.stock.upsertByName({ name: 'yogurt', bestBefore: '2026-11-08' })
    await repos.stock.upsertByName({ name: 'rice', bestBefore: '2027-01-01' })
    await repos.stock.upsertByName({ name: 'bad date', bestBefore: 'tomorrow' })
    await repos.stock.upsertByName({ name: 'gone', status: 'need', bestBefore: '2026-11-01' })
    expect((await repos.stock.expiring('2026-11-06', 3)).map((s) => s.name)).toEqual(['milk', 'yogurt'])
    expect(await repos.stock.expiring('garbage')).toEqual([])
    expect((await repos.stock.byName('bad date'))?.bestBefore).toBeNull()
  })
})

describe('overrides and settings', () => {
  it('stores overrides by canonical name and clears them', async () => {
    const { repos } = await setup()
    await repos.overrides.set('Oat Milks', 'beverages')
    expect((await repos.overrides.map()).get('oat milk')).toBe('beverages')
    await repos.overrides.clear('oat milk')
    expect((await repos.overrides.map()).size).toBe(0)
    await repos.overrides.set('  ', 'pantry')
    expect((await repos.overrides.map()).size).toBe(0)
  })
  it('stores JSON settings with fallbacks', async () => {
    const { repos } = await setup()
    expect(await repos.settings.get('currency', 'EUR')).toBe('EUR')
    await repos.settings.set('currency', 'RON')
    await repos.settings.set('prefs', { a: [1, 2] })
    expect(await repos.settings.get('currency', 'EUR')).toBe('RON')
    expect(await repos.settings.get('prefs', {})).toEqual({ a: [1, 2] })
  })
})
