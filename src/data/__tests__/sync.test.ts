// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { applyChanges, collectChanges } from '../sync'
import { setup } from './helpers'

async function twoDevices() {
  const a = await setup(1_700_000_000_000)
  const b = await setup(1_700_000_500_000)
  return { a, b }
}
const sync = async (from: Awaited<ReturnType<typeof setup>>, to: Awaited<ReturnType<typeof setup>>, since = 0) =>
  applyChanges(to.db, await collectChanges(from.db, since), { now: to.now })

describe('collect and apply', () => {
  it('copies lists, items, stores, templates, stock and settings to another device', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'Weekly' })
    await a.repos.items.add(l.id, { name: 'milk', qty: 2, unit: 'l' })
    const s = await a.repos.stores.create({ name: 'Market' })
    await a.repos.stores.setAisleOrder(s.id, ['dairy_eggs'])
    await a.repos.templates.create({ name: 'T', items: [{ name: 'eggs' }] })
    await a.repos.stock.upsertByName({ name: 'rice' })
    await a.repos.settings.set('currency', 'RON')
    await a.repos.overrides.set('milk', 'pantry')
    const rep = await sync(a, b)
    expect(rep.rejected).toBe(0)
    expect(await b.repos.items.forList(l.id)).toHaveLength(1)
    expect(await b.repos.stores.aisleOrder(s.id)).toEqual(await a.repos.stores.aisleOrder(s.id))
    expect((await b.repos.templates.all())).toHaveLength(1)
    expect((await b.repos.stock.all())).toHaveLength(1)
    expect(await b.repos.settings.get('currency', '')).toBe('RON')
    expect((await b.repos.overrides.map()).get('milk')).toBe('pantry')
  })
  it('collects only rows changed after the cursor and applying twice changes nothing', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    await a.repos.items.add(l.id, { name: 'milk' })
    const cursor = a.clock()
    await a.repos.items.add(l.id, { name: 'bread' })
    const delta = await collectChanges(a.db, cursor)
    expect(Object.keys(delta)).toEqual(['item'])
    expect(delta.item).toHaveLength(1)
    await sync(a, b)
    const again = await sync(a, b)
    expect(again.applied).toEqual({})
  })
  it('propagates deletes', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const i = (await a.repos.items.add(l.id, { name: 'milk' })).item
    await sync(a, b)
    await a.repos.items.remove(i.id)
    await sync(a, b)
    expect(await b.repos.items.forList(l.id)).toEqual([])
  })
})

describe('shared-list merge in practice (docs/merge-semantics.md)', () => {
  it('a tick at the shelf survives a rename at home', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const i = (await a.repos.items.add(l.id, { name: 'milk' })).item
    await sync(a, b)
    a.set(1_700_001_000_000)
    await a.repos.items.setChecked(i.id, true, 'phone')
    b.set(1_700_002_000_000) // the rename happens LATER than the tick
    await b.repos.items.update(i.id, { name: 'oat milk' })
    await sync(a, b)
    await sync(b, a)
    for (const d of [a, b]) {
      const it = (await d.repos.items.get(i.id))!
      expect(it.name).toBe('oat milk')
      expect(it.checked).toBe(true)
      expect(it.checkedBy).toBe('phone')
    }
  })
  it('both devices converge after concurrent edits, exchanged in either order', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const i = (await a.repos.items.add(l.id, { name: 'eggs', qty: 6 })).item
    const j = (await a.repos.items.add(l.id, { name: 'bread' })).item
    await sync(a, b)
    a.set(1_700_001_000_000)
    b.set(1_700_001_500_000)
    await a.repos.items.update(i.id, { qty: 12 })
    await a.repos.items.remove(j.id)
    await b.repos.items.update(i.id, { qty: 10 })
    await b.repos.items.setChecked(j.id, true)
    const fromA = await collectChanges(a.db, 0)
    const fromB = await collectChanges(b.db, 0)
    await applyChanges(a.db, fromB, { now: a.now })
    await applyChanges(b.db, fromA, { now: b.now })
    const snap = async (d: typeof a) => (await d.db.all('SELECT * FROM item ORDER BY id')).map((r) => ({ ...r }))
    expect(await snap(a)).toEqual(await snap(b))
    expect((await a.repos.items.get(i.id))?.qty).toBe(10) // b wrote last
    expect(await a.repos.items.get(j.id)).toBeNull() // a's delete is content; b's later tick does not stamp the content clock, so it cannot resurrect it
  })
  it('reports an overwritten edit', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const i = (await a.repos.items.add(l.id, { name: 'eggs', qty: 6 })).item
    await sync(a, b)
    a.set(1_700_001_000_000)
    await a.repos.items.update(i.id, { qty: 12 })
    b.set(1_700_002_000_000)
    await b.repos.items.update(i.id, { qty: 10 })
    const rep = await sync(b, a)
    expect(rep.overwrittenItems).toEqual([i.id])
  })
  it('folds the same item added on two devices into one line', async () => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    await sync(a, b)
    await a.repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })
    await b.repos.items.add(l.id, { name: 'Milk', qty: 2, unit: 'l' })
    const rep = await sync(b, a)
    expect(rep.collapsed).toHaveLength(1)
    const open = await a.repos.items.forList(l.id)
    expect(open).toHaveLength(1)
    expect(open[0].qty).toBe(2)
    await sync(a, b)
    expect((await b.repos.items.forList(l.id)).map((x) => x.qty)).toEqual([2])
  })
  it('resolves the same stock name created on two devices to one row', async () => {
    const { a, b } = await twoDevices()
    await a.repos.stock.upsertByName({ name: 'rice', status: 'have' })
    b.set(1_700_001_000_000)
    await b.repos.stock.upsertByName({ name: 'Rice', status: 'need' })
    await sync(b, a)
    await sync(a, b)
    const sa = await a.repos.stock.all()
    const sb = await b.repos.stock.all()
    expect(sa).toHaveLength(1)
    expect(sb).toHaveLength(1)
    expect(sa[0].id).toBe(sb[0].id)
    expect(sa[0].status).toBe('need') // fresher content
  })
})

describe('untrusted remote rows', () => {
  it('ignores unknown columns and unknown tables, rejects bad rows, never throws', async () => {
    const a = await setup()
    const l = await a.repos.lists.create({ name: 'L' })
    const rep = await applyChanges(a.db, {
      item: [
        { id: 'x1', list_id: l.id, name: 'ok', normalized_name: 'ok', aisle: 'other', position: 0, created_at: 1, updated_at: 5, deleted: 0, evil_column: 'DROP TABLE item' },
        { id: 'x2', name: { nested: true }, updated_at: 5 },
        { id: '', updated_at: 5 },
        { id: 'x3', updated_at: 'now' },
        { id: 'x4', updated_at: 5 }, // missing NOT NULL columns
      ],
      nope: [{ id: 'z', updated_at: 1 }],
    } as never)
    expect(rep.applied.item).toBe(1)
    expect(rep.rejected).toBe(4)
    expect((await a.repos.items.get('x1'))?.name).toBe('ok')
    expect(await a.db.get("SELECT name FROM sqlite_master WHERE name='item'")).not.toBeNull()
  })
  it('rejects column names that are really SQL', async () => {
    const a = await setup()
    const rep = await applyChanges(a.db, { setting: [{ id: 'k', value: '1', updated_at: 1, deleted: 0, 'x) VALUES (1); DROP TABLE setting; --': 'x' }] } as never)
    expect(rep.applied.setting).toBe(1)
    expect(await a.db.get("SELECT name FROM sqlite_master WHERE name='setting'")).not.toBeNull()
  })
})

describe('edit versus stale tick (content clock)', () => {
  it.each(['a first', 'b first'])('keeps the edit and the tick, applied %s', async (order) => {
    const { a, b } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const i = (await a.repos.items.add(l.id, { name: 'milk', qty: 1, unit: 'l' })).item
    await sync(a, b)
    a.set(1_700_001_000_000)
    b.set(1_700_001_500_000)
    await a.repos.items.update(i.id, { qty: 3 }) // home edits
    await b.repos.items.setChecked(i.id, true, 'shop') // shopper ticks the stale copy later
    const fromA = await collectChanges(a.db, 0)
    const fromB = await collectChanges(b.db, 0)
    if (order === 'a first') {
      await applyChanges(a.db, fromB, { now: a.now })
      await applyChanges(b.db, fromA, { now: b.now })
    } else {
      await applyChanges(b.db, fromA, { now: b.now })
      await applyChanges(a.db, fromB, { now: a.now })
    }
    for (const d of [a, b]) expect(await d.repos.items.get(i.id)).toMatchObject({ qty: 3, checked: true, checkedBy: 'shop' })
  })
})

describe('rejected rows say why', () => {
  it('an item without created_at is rejected with the missing column named', async () => {
    const { a } = await twoDevices()
    const l = await a.repos.lists.create({ name: 'L' })
    const row = { id: 'x1', list_id: l.id, name: 'milk', normalized_name: 'milk', aisle: 'other', position: 0, updated_at: 5 }
    const rep = await applyChanges(a.db, { item: [row] }, { now: a.now })
    expect(rep.rejected).toBe(1)
    expect(rep.rejections[0]).toMatchObject({ table: 'item', id: 'x1' })
    expect(rep.rejections[0].reason).toContain('created_at')
    expect(await a.db.get('SELECT id FROM item WHERE id=?', ['x1'])).toBeFalsy()
  })
})
