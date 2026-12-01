// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Item } from '../../../data/types'
import { DEFAULT_AISLE_ORDER } from '../../../domain/categories'
import {
  WALK_IDLE_MS, WALK_SECOND_TICK_MS, emptyWalk, hasWalk, isExpired, isWalking, jumpTo, leaveWalk, onTick, onUntick,
  settleJump, shouldStartWalk, walkMinutes, walkView, type WalkState,
} from '../session'

const MIN = 60_000
const T0 = 1_700_000_000_000
const base = emptyWalk('l')
const tick = (s: WalkState, now: number, o: Partial<Parameters<typeof onTick>[2]> = {}) =>
  onTick(s, now, { storeSet: true, firstActionSinceForeground: false, candidateStillTicked: true, openBefore: 10, ...o })

describe('shouldStartWalk', () => {
  const ctx = { now: T0, storeSet: true, firstActionSinceForeground: false, candidateStillTicked: true }
  it('not from one tick without a store', () => {
    expect(shouldStartWalk(base, { ...ctx, storeSet: false, firstActionSinceForeground: true })).toBe(false)
  })
  it('from the first action since the foreground when the list has a store', () => {
    expect(shouldStartWalk(base, { ...ctx, firstActionSinceForeground: true })).toBe(true)
  })
  it('not from a later tick at home, with a store set', () => {
    expect(shouldStartWalk(base, ctx)).toBe(false)
  })
  it('from a second tick within 3 minutes', () => {
    const s: WalkState = { ...base, candidateTickAt: T0 - (WALK_SECOND_TICK_MS - 1) }
    expect(shouldStartWalk(s, ctx)).toBe(true)
    expect(shouldStartWalk(s, { ...ctx, storeSet: false })).toBe(true)
  })
  it('not from a second tick after 3 minutes', () => {
    const s: WalkState = { ...base, candidateTickAt: T0 - WALK_SECOND_TICK_MS }
    expect(shouldStartWalk(s, ctx)).toBe(false)
  })
  it('an unticked candidate does not count', () => {
    const s: WalkState = { ...base, candidateTickAt: T0 - MIN }
    expect(shouldStartWalk(s, { ...ctx, candidateStillTicked: false })).toBe(false)
  })
})

describe('onTick', () => {
  it('records a lone tick as the candidate and starts nothing', () => {
    const s = tick(base, T0, { storeSet: false, openBefore: 15 })
    expect(s).toMatchObject({ active: false, startedAt: null, candidateTickAt: T0, openAtStart: 15 })
    expect(isWalking(s)).toBe(false)
  })
  it('a first tick with a store, first since the foreground, starts at once', () => {
    const s = tick(base, T0, { firstActionSinceForeground: true, openBefore: 15 })
    expect(s).toMatchObject({ active: true, startedAt: T0, lastTickAt: T0, openAtStart: 15, candidateTickAt: null })
  })
  it('the second tick within 3 minutes starts the walk at the first tick, with the open count of the first', () => {
    const a = tick(base, T0, { storeSet: false, openBefore: 15 })
    const b = tick(a, T0 + 2 * MIN, { storeSet: false, openBefore: 14 })
    expect(b).toMatchObject({ active: true, startedAt: T0, openAtStart: 15, candidateTickAt: null, lastTickAt: T0 + 2 * MIN })
  })
  it('the second tick after 3 minutes only replaces the candidate', () => {
    const a = tick(base, T0, { storeSet: false, openBefore: 15 })
    const b = tick(a, T0 + 4 * MIN, { storeSet: false, openBefore: 14 })
    expect(b).toMatchObject({ active: false, startedAt: null, candidateTickAt: T0 + 4 * MIN, openAtStart: 14 })
  })
  it('an unticked candidate is not a first tick', () => {
    const a = tick(base, T0, { storeSet: false, openBefore: 15 })
    const b = tick(a, T0 + MIN, { storeSet: false, candidateStillTicked: false, openBefore: 15 })
    expect(b.active).toBe(false)
  })
  it('ticks inside a walk keep startedAt and move lastTickAt', () => {
    const w = tick(base, T0, { firstActionSinceForeground: true })
    const n = tick(w, T0 + 5 * MIN, { storeSet: false })
    expect(n).toMatchObject({ active: true, startedAt: T0, lastTickAt: T0 + 5 * MIN })
  })
})

describe('expiry, leave and resume, undo', () => {
  const walking = tick(base, T0, { firstActionSinceForeground: true, openBefore: 12 })
  it('expires 30 minutes after the last tick, not before', () => {
    expect(isExpired(walking, T0 + WALK_IDLE_MS)).toBe(false)
    expect(isExpired(walking, T0 + WALK_IDLE_MS + 1)).toBe(true)
    expect(isExpired(base, T0 + 99 * MIN)).toBe(false)
  })
  it('a tick after expiry starts from scratch', () => {
    const s = tick(walking, T0 + 31 * MIN, { storeSet: false, openBefore: 5 })
    expect(s).toMatchObject({ active: false, startedAt: null, candidateTickAt: T0 + 31 * MIN, openAtStart: 5 })
  })
  it('leaving keeps the session; the next tick returns to the walk with the clock running', () => {
    const left = leaveWalk(walking)
    expect(left).toMatchObject({ active: false, startedAt: T0 })
    expect(hasWalk(left)).toBe(true)
    expect(isWalking(left)).toBe(false)
    const back = tick(left, T0 + 10 * MIN, { storeSet: false })
    expect(back).toMatchObject({ active: true, startedAt: T0 })
    expect(walkMinutes(back, T0 + 41 * MIN)).toBe(41)
  })
  it('undoing the only tick ends the walk', () => {
    expect(onUntick(walking, T0 + 1000, 0)).toEqual(emptyWalk('l'))
  })
  it('an untick with ticks left changes nothing', () => {
    expect(onUntick(walking, T0 + 1000, 3)).toBe(walking)
  })
  it('leaving a session that is not a walk does nothing', () => {
    expect(leaveWalk(base)).toBe(base)
  })
})

let n = 0
const item = (name: string, aisle: string, o: Partial<Item> = {}): Item => ({
  id: `i${++n}`, listId: 'l', name, normalizedName: name, qty: null, unit: null, aisle, note: null, priceCents: null,
  checked: false, unavailable: false, checkedAt: null, checkedBy: null, sourceApp: null, sourceRef: null, sourceTitle: null,
  addedBy: null, position: n, createdAt: n, updatedAt: n, ...o,
})
const view = (items: Item[], order: readonly string[] = DEFAULT_AISLE_ORDER, labels: Record<string, string> = {}) => {
  const openItems = items.filter((i) => !i.checked && !i.unavailable)
  const byAisle = new Map<string, Item[]>()
  for (const i of openItems) byAisle.set(i.aisle, [...(byAisle.get(i.aisle) ?? []), i])
  return {
    aisleOrder: order,
    labels,
    open: [...byAisle].map(([aisle, its]) => ({ aisle, items: its })),
    unavailable: items.filter((i) => i.unavailable),
    done: items.filter((i) => i.checked),
  }
}

describe('walkView', () => {
  const items = () => [
    item('Bread', 'bakery', { checked: true }),
    item('Spinach', 'produce', { checked: true }),
    item('Milk', 'dairy_eggs', { checked: true }),
    item('Penne', 'pantry'),
    item('Tomatoes', 'pantry'),
    item('Basmati', 'pantry', { unavailable: true }),
    item('Peas', 'frozen'),
    item('Dish soap', 'household'),
    item('Bin bags', 'household'),
  ]
  it('the current aisle is the first in store order with open items', () => {
    const v = walkView(view(items()), { jumpTo: null })
    expect(v.current?.aisle).toBe('frozen')
    // the store order here is the default: frozen before pantry
    expect(v.next?.aisle).toBe('pantry')
    expect(v.later.map((l) => l.aisle)).toEqual(['household'])
    expect(v.later[0]).toMatchObject({ open: 2, names: ['Dish soap', 'Bin bags'] })
  })
  it('counts positions among the aisles that have items, done aisles included', () => {
    const v = walkView(view(items()), { jumpTo: null })
    expect(v.total).toBe(6)
    expect(v.index).toMatchObject({ produce: 1, bakery: 2, dairy_eggs: 3, frozen: 4, pantry: 5, household: 6 })
    expect(v.done.map((r) => r.item.name).sort()).toEqual(['Bread', 'Milk', 'Spinach'])
  })
  it('Not here rows stay in place in their aisle and do not count as to get', () => {
    const v = walkView(view(items()), { jumpTo: 'pantry' })
    expect(v.current?.aisle).toBe('pantry')
    expect(v.current?.open).toBe(2)
    expect(v.current?.rows.map((r) => [r.item.name, r.state])).toEqual([['Penne', 'open'], ['Tomatoes', 'open'], ['Basmati', 'missing']])
  })
  it('Not here rows of an aisle with nothing open left are kept in `missing`', () => {
    const its = [item('Chicken', 'meat_fish', { unavailable: true }), item('Peas', 'frozen'), item('Basmati', 'pantry', { unavailable: true }), item('Penne', 'pantry')]
    const v = walkView(view(its), { jumpTo: null })
    expect(v.missing.map((r) => r.item.name)).toEqual(['Chicken'])
    expect(v.missing[0]?.state).toBe('missing')
    expect(v.current?.aisle).toBe('frozen')
    const none = walkView(view([item('Peas', 'frozen')]), { jumpTo: null })
    expect(none.missing).toEqual([])
  })
  it('honours jumpTo, and the aisles it skipped become lines', () => {
    const v = walkView(view(items()), { jumpTo: 'household' })
    expect(v.current?.aisle).toBe('household')
    expect(v.next).toBeNull()
    expect(v.later.map((l) => l.aisle)).toEqual(['frozen', 'pantry'])
    expect(v.finishPrimary).toBe(false)
  })
  it('a jumpTo with nothing open falls back to the first open aisle, and settleJump clears it', () => {
    const its = items()
    const v0 = view(its)
    expect(walkView(v0, { jumpTo: 'bakery' }).current?.aisle).toBe('frozen')
    const s: WalkState = jumpTo(emptyWalk('l'), 'bakery')
    expect(settleJump(s, v0).jumpTo).toBeNull()
    expect(settleJump(jumpTo(emptyWalk('l'), 'household'), v0).jumpTo).toBe('household')
  })
  it('finishPrimary only in the last open aisle, or when nothing is open', () => {
    const its = items()
    expect(walkView(view(its), { jumpTo: null }).finishPrimary).toBe(false)
    const last = its.filter((i) => i.aisle === 'household' || i.checked)
    expect(walkView(view(last), { jumpTo: null }).finishPrimary).toBe(true)
    const allDone = its.map((i) => ({ ...i, checked: true, unavailable: false }))
    const v = walkView(view(allDone), { jumpTo: null })
    expect(v.current).toBeNull()
    expect(v.finishPrimary).toBe(true)
  })
  it('an aisle that gets an item after being done becomes current again', () => {
    const its = [item('Bread', 'bakery', { checked: true }), item('Pasta', 'pantry')]
    expect(walkView(view(its), { jumpTo: null }).current?.aisle).toBe('pantry')
    its.push(item('Rolls', 'bakery'))
    expect(walkView(view(its), { jumpTo: null }).current?.aisle).toBe('bakery')
  })
  it("uses the store's labels", () => {
    const v = walkView(view(items(), DEFAULT_AISLE_ORDER, { pantry: 'Aisle 4: tins' }), { jumpTo: 'pantry' })
    expect(v.current?.label).toBe('Aisle 4: tins')
  })
})
