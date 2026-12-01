// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { TripTick } from '../../../data/types'
import { staplesCount } from '../count'
import { addCount, addStaples, checkedByDefault, loadStapleSets, USUAL_ID } from '../model'

type Phone = Awaited<ReturnType<typeof setup>>
let n = 0
const tick = (name: string, over: Partial<TripTick> = {}): TripTick => ({ itemId: `i${++n}`, key: name.toLowerCase(), name, aisle: 'pantry', qty: null, unit: null, at: 1, ...over })

async function shops(p: Phone, listId: string, names: string[][]) {
  let t = 1000
  for (const ns of names) await p.repos.trips.add({ listId, storeId: null, startedAt: t, finishedAt: (t += 1000), walk: false, openAtStart: ns.length, ticks: ns.map((x) => tick(x)) })
}

describe('staples sets', () => {
  it('has no sets and a count of 0 on a fresh phone', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    expect(await loadStapleSets(p.repos, l.id)).toEqual([])
    expect(await staplesCount(p.repos, l.id)).toBe(0)
  })

  it('a saved set pre-checks what is not open and marks what is open as ON THE LIST', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    const t = await p.repos.templates.create({ name: 'Weekly', items: [{ name: 'milk', qty: 2, unit: 'l' }, { name: 'eggs' }, { name: 'bread' }] })
    await p.repos.items.add(l.id, { name: 'Milk' })
    const [set] = await loadStapleSets(p.repos, l.id)
    expect(set).toMatchObject({ id: t.id, name: 'Weekly', learned: false })
    expect(set.lines.map((x) => [x.name, x.onList])).toEqual([['milk', true], ['eggs', false], ['bread', false]])
    expect([...checkedByDefault(set)].sort()).toEqual(['bread', 'egg'])
    expect(addCount(set, checkedByDefault(set))).toBe(2)
    expect(await staplesCount(p.repos, l.id)).toBe(2)
  })

  it('adding twice does not double the milk', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    await p.repos.templates.create({ name: 'Weekly', items: [{ name: 'milk', qty: 2, unit: 'l' }, { name: 'eggs', qty: 6 }, { name: 'bread' }] })
    let [set] = await loadStapleSets(p.repos, l.id)
    expect(await addStaples(p.repos, l.id, set, checkedByDefault(set), 'Ana')).toBe(3)
    ;[set] = await loadStapleSets(p.repos, l.id)
    expect(set.lines.every((x) => x.onList)).toBe(true)
    expect(addCount(set, checkedByDefault(set))).toBe(0)
    expect(await addStaples(p.repos, l.id, set, new Set(set.lines.map((x) => x.key)), 'Ana')).toBe(0)
    const items = await p.repos.items.forList(l.id)
    expect(items).toHaveLength(3)
    expect(items.find((i) => i.name === 'milk')).toMatchObject({ qty: 2, unit: 'l', sourceApp: 'template', addedBy: 'Ana', sourceTitle: 'Weekly' })
  })

  it('adds only the lines left checked', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    await p.repos.templates.create({ name: 'Weekly', items: [{ name: 'milk' }, { name: 'eggs' }, { name: 'bread' }] })
    const [set] = await loadStapleSets(p.repos, l.id)
    const checked = checkedByDefault(set)
    checked.delete('milk')
    expect(await addStaples(p.repos, l.id, set, checked, null)).toBe(2)
    expect((await p.repos.items.forList(l.id)).map((i) => i.name).sort()).toEqual(['bread', 'eggs'])
  })

  it('Usual comes first once two shops agree on at least 3 things, and the count follows it', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    await p.repos.templates.create({ name: 'Party', items: [{ name: 'chips' }] })
    await shops(p, l.id, [['milk', 'eggs', 'bread', 'jam'], ['milk', 'eggs', 'bread']])
    const sets = await loadStapleSets(p.repos, l.id)
    expect(sets.map((s) => s.id)).toEqual([USUAL_ID, sets[1].id])
    expect(sets[0]).toMatchObject({ name: 'Usual', learned: true })
    expect(sets[0].lines.map((x) => x.name).sort()).toEqual(['bread', 'eggs', 'milk'])
    expect(await staplesCount(p.repos, l.id)).toBe(3)
    await p.repos.items.add(l.id, { name: 'milk' })
    expect(await staplesCount(p.repos, l.id)).toBe(2)
    const [usual] = await loadStapleSets(p.repos, l.id)
    expect(await addStaples(p.repos, l.id, usual, checkedByDefault(usual), null)).toBe(2)
    expect((await p.repos.items.forList(l.id)).find((i) => i.name === 'eggs')?.sourceRef).toBe(USUAL_ID)
  })

  it('no Usual after one shop or with fewer than 3 repeats', async () => {
    const p = await setup()
    const l = await p.repos.lists.create({ name: 'Weekly' })
    await shops(p, l.id, [['milk', 'eggs', 'bread']])
    expect(await loadStapleSets(p.repos, l.id)).toEqual([])
    await shops(p, l.id, [['milk', 'eggs', 'salt']])
    expect(await loadStapleSets(p.repos, l.id)).toEqual([])
  })
})
