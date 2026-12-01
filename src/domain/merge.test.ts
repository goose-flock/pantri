// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { collapseDuplicates, mergeItemRow, mergeItems, mergeLww, compareItems, type ItemRow } from './merge'

const row = (o: Partial<ItemRow> = {}): ItemRow => ({
  id: 'i1', list_id: 'L', name: 'milk', normalized_name: 'milk', qty: null, unit: null, aisle: 'dairy_eggs', note: null,
  price_cents: null, checked: 0, unavailable: 0, checked_at: null, checked_by: null, source_app: null, source_ref: null,
  source_title: null, position: 0, created_at: 100, updated_at: 100, deleted: 0, ...o,
})

describe('mergeItemRow: a tick never clobbers an edit (content clock)', () => {
  const base = row({ name: 'milk', qty: 1, unit: 'l', updated_at: 5, content_updated_at: 5 })
  const edited = { ...base, qty: 3, updated_at: 10, content_updated_at: 10 } // home edits qty at t=10
  const stale = { ...base, checked: 1, checked_at: 20, checked_by: 'shop', updated_at: 20, content_updated_at: 5 } // shopper ticks the stale copy at t=20
  it.each([
    ['edit, stale tick', edited, stale],
    ['stale tick, edit', stale, edited],
  ])('%s keeps both', (_n, x, y) => {
    const m = mergeItemRow(x, y)
    expect(m.qty).toBe(3)
    expect(m.checked).toBe(1)
    expect(m.checked_by).toBe('shop')
    expect(m.updated_at).toBe(20)
    expect(m.content_updated_at).toBe(10)
  })
  it('an edit made after the tick also keeps the tick', () => {
    const later = { ...base, name: 'oat milk', updated_at: 30, content_updated_at: 30 }
    const m = mergeItemRow(stale, later)
    expect(m.name).toBe('oat milk')
    expect(m.checked).toBe(1)
  })
  it('a delete is content: a tick on a stale copy does not resurrect it', () => {
    const del = { ...base, deleted: 1, updated_at: 12, content_updated_at: 12 }
    expect(mergeItemRow(del, stale).deleted).toBe(1)
    expect(mergeItemRow(stale, del).deleted).toBe(1)
  })
})

describe('mergeItemRow: content is last-write-wins', () => {
  it('later edit wins either way round', () => {
    const a = row({ name: 'milk', updated_at: 200 })
    const b = row({ name: 'oat milk', updated_at: 300 })
    expect(mergeItemRow(a, b).name).toBe('oat milk')
    expect(mergeItemRow(b, a).name).toBe('oat milk')
  })
  it('quantity is LWW, not additive (documented limitation)', () => {
    const base = row({ qty: 1 })
    const a = { ...base, qty: 2, updated_at: 200 }
    const b = { ...base, qty: 3, updated_at: 300 }
    expect(mergeItemRow(a, b).qty).toBe(3)
  })
  it('later delete beats earlier edit; later edit beats earlier delete', () => {
    const edit = row({ name: 'x', updated_at: 200 })
    const del = row({ deleted: 1, updated_at: 300 })
    expect(mergeItemRow(edit, del).deleted).toBe(1)
    expect(mergeItemRow(del, { ...edit, updated_at: 400 }).deleted).toBe(0)
  })
  it('exact timestamp tie: tombstone wins, then canonical order, regardless of argument order', () => {
    const live = row({ updated_at: 500, name: 'a' })
    const dead = row({ updated_at: 500, deleted: 1, name: 'a' })
    expect(mergeItemRow(live, dead).deleted).toBe(1)
    expect(mergeItemRow(dead, live).deleted).toBe(1)
    const x = row({ updated_at: 500, name: 'aaa' })
    const y = row({ updated_at: 500, name: 'bbb' })
    expect(mergeItemRow(x, y)).toEqual(mergeItemRow(y, x))
  })
  it('keeps earliest created_at and latest updated_at', () => {
    const m = mergeItemRow(row({ created_at: 50, updated_at: 200 }), row({ created_at: 80, updated_at: 300 }))
    expect(m.created_at).toBe(50)
    expect(m.updated_at).toBe(300)
  })
})

describe('mergeItemRow: checked state has its own clock', () => {
  it('a tick survives a later rename on the other device', () => {
    const ticked = row({ checked: 1, checked_at: 200, checked_by: 'A', updated_at: 200 })
    const renamed = row({ name: 'oat milk', updated_at: 300 })
    const m = mergeItemRow(ticked, renamed)
    expect(m.name).toBe('oat milk')
    expect(m.checked).toBe(1)
    expect(m.checked_at).toBe(200)
    expect(mergeItemRow(renamed, ticked)).toEqual(m)
  })
  it('a later un-tick beats an earlier tick', () => {
    const ticked = row({ checked: 1, checked_at: 200, updated_at: 200 })
    const unticked = row({ checked: 0, checked_at: 300, updated_at: 300 })
    expect(mergeItemRow(ticked, unticked).checked).toBe(0)
    expect(mergeItemRow(unticked, ticked).checked).toBe(0)
  })
  it('equal clocks: checked beats not-here beats open', () => {
    const open = row({ checked_at: 200, updated_at: 200 })
    const gone = row({ unavailable: 1, checked_at: 200, updated_at: 200 })
    const done = row({ checked: 1, checked_at: 200, updated_at: 200 })
    expect(mergeItemRow(open, gone).unavailable).toBe(1)
    expect(mergeItemRow(gone, done).checked).toBe(1)
    expect(mergeItemRow(done, open).checked).toBe(1)
  })
  it('never-touched beats nothing: a tick at any time beats "never ticked"', () => {
    const never = row({ updated_at: 500 })
    const ticked = row({ checked: 1, checked_at: 150, updated_at: 150 })
    expect(mergeItemRow(never, ticked).checked).toBe(1)
  })
  it('a later delete still wins over an earlier tick', () => {
    const ticked = row({ checked: 1, checked_at: 200, updated_at: 200 })
    const del = row({ deleted: 1, updated_at: 300 })
    expect(mergeItemRow(ticked, del).deleted).toBe(1)
  })
  it('rows without a content clock fall back to updated_at: a later tick beats an earlier delete', () => {
    const del = row({ deleted: 1, updated_at: 200 })
    const ticked = row({ checked: 1, checked_at: 300, updated_at: 300 })
    const m = mergeItemRow(del, ticked)
    expect(m.deleted).toBe(0)
    expect(m.checked).toBe(1)
  })
})

/** Seeded PRNG so failures reproduce. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('merge laws (randomised, seeded)', () => {
  const gen = (r: () => number): ItemRow => {
    const t = () => Math.floor(r() * 5) * 100 + 100 // few distinct clocks -> many ties
    const upd = t()
    const checked = r() < 0.4 ? 1 : 0
    return row({
      name: ['milk', 'oat milk', 'eggs'][Math.floor(r() * 3)],
      qty: r() < 0.5 ? null : Math.floor(r() * 3) + 1,
      checked,
      unavailable: !checked && r() < 0.3 ? 1 : 0,
      checked_at: r() < 0.5 ? null : Math.min(t(), upd),
      checked_by: ['A', 'B', null][Math.floor(r() * 3)],
      updated_at: upd,
      deleted: r() < 0.2 ? 1 : 0,
      created_at: t(),
      position: Math.floor(r() * 3),
    })
  }
  it('is commutative, associative and idempotent', () => {
    const r = rng(7)
    for (let n = 0; n < 500; n++) {
      const a = gen(r), b = gen(r), c = gen(r)
      expect(mergeItemRow(a, b)).toEqual(mergeItemRow(b, a))
      expect(mergeItemRow(mergeItemRow(a, b), c)).toEqual(mergeItemRow(a, mergeItemRow(b, c)))
      const m = mergeItemRow(a, b)
      expect(mergeItemRow(m, m)).toEqual(m)
      expect(mergeItemRow(m, a)).toEqual(m)
      expect(mergeItemRow(m, b)).toEqual(m)
    }
  })
  it('mergeLww has the same laws', () => {
    const r = rng(11)
    for (let n = 0; n < 300; n++) {
      const a = gen(r), b = gen(r), c = gen(r)
      expect(mergeLww(a, b)).toEqual(mergeLww(b, a))
      expect(mergeLww(mergeLww(a, b), c)).toEqual(mergeLww(a, mergeLww(b, c)))
      expect(mergeLww(a, a)).toEqual(a)
    }
  })
  it('two devices exchanging rows in any order converge', () => {
    const r = rng(3)
    for (let n = 0; n < 100; n++) {
      const ids = ['a', 'b', 'c', 'd']
      const mk = () => ids.filter(() => r() < 0.8).map((id) => ({ ...gen(r), id }))
      const d1 = mk(), d2 = mk()
      const a = mergeItems(d1, d2).merged
      const b = mergeItems(d2, d1).merged
      expect(a).toEqual(b)
      // exchanging again changes nothing
      expect(mergeItems(a, d1).changed).toEqual([])
      expect(mergeItems(a, d2).changed).toEqual([])
    }
  })
})

describe('mergeItems', () => {
  it('unions rows, reports what changed and which edits were overwritten', () => {
    const local = [row({ id: 'a', name: 'milk', updated_at: 200 }), row({ id: 'b', updated_at: 200 })]
    const remote = [row({ id: 'a', name: 'oat milk', updated_at: 300 }), row({ id: 'c', updated_at: 300 })]
    const r = mergeItems(local, remote)
    expect(r.merged.map((x) => x.id).sort()).toEqual(['a', 'b', 'c'])
    expect(r.changed.map((x) => x.id).sort()).toEqual(['a', 'c'])
    expect(r.overwritten).toEqual(['a'])
  })
  it('does not call a remote-only tick an overwritten edit', () => {
    const local = [row({ id: 'a', updated_at: 200 })]
    const remote = [row({ id: 'a', checked: 1, checked_at: 300, updated_at: 300 })]
    expect(mergeItems(local, remote).overwritten).toEqual([])
  })
  it('orders by position, created_at, id', () => {
    const rows = [row({ id: 'z', position: 1 }), row({ id: 'b', position: 0, created_at: 5 }), row({ id: 'a', position: 0, created_at: 5 })]
    expect([...rows].sort(compareItems).map((r) => r.id)).toEqual(['a', 'b', 'z'])
  })
})

describe('collapseDuplicates: units and keys', () => {
  it('keeper with no qty but a unit adopts the other qty WITH its own unit (never 1000 kg)', () => {
    const keeper = row({ id: 'k', name: 'flour', normalized_name: 'flour', qty: null, unit: 'g', created_at: 1 })
    const other = row({ id: 'o', name: 'flour', normalized_name: 'flour', qty: 1, unit: 'kg', created_at: 2 })
    const r = collapseDuplicates([keeper, other], 999)
    const k = r.rows.find((x) => x.id === 'k')!
    expect(k).toMatchObject({ qty: 1, unit: 'kg' })
    expect(r.removed).toEqual(['o'])
    expect(r.rows.find((x) => x.id === 'o')!.deleted).toBe(1)
  })
  it('both quantities present: larger one, in the keeper unit', () => {
    const keeper = row({ id: 'k', name: 'flour', normalized_name: 'flour', qty: 500, unit: 'g', created_at: 1 })
    const other = row({ id: 'o', name: 'flour', normalized_name: 'flour', qty: 1, unit: 'kg', created_at: 2 })
    expect(collapseDuplicates([keeper, other], 9).rows.find((x) => x.id === 'k')).toMatchObject({ qty: 1000, unit: 'g' })
  })
  it('rows with an empty key are never folded together', () => {
    const a = row({ id: 'a', name: '🍎', normalized_name: '', created_at: 1 })
    const b = row({ id: 'b', name: '🍌', normalized_name: '', created_at: 2 })
    expect(collapseDuplicates([a, b], 9).removed).toEqual([])
  })
})

describe('collapseDuplicates', () => {
  it('folds concurrent adds of the same thing into the earliest, taking the larger quantity', () => {
    const rows = [
      row({ id: 'a', qty: 1, unit: 'l', created_at: 100 }),
      row({ id: 'b', qty: 2, unit: 'l', created_at: 150, name: 'Milk' }),
    ]
    const r = collapseDuplicates(rows, 900)
    expect(r.removed).toEqual(['b'])
    expect(r.rows.find((x) => x.id === 'a')).toMatchObject({ qty: 2, unit: 'l', deleted: 0, updated_at: 900 })
    expect(r.rows.find((x) => x.id === 'b')).toMatchObject({ deleted: 1, updated_at: 900 })
  })
  it('converts units when comparing (500 ml vs 1 l keeps 1 l worth)', () => {
    const rows = [row({ id: 'a', qty: 500, unit: 'ml' }), row({ id: 'b', qty: 1, unit: 'l', created_at: 200 })]
    const r = collapseDuplicates(rows, 900)
    expect(r.rows.find((x) => x.id === 'a')?.qty).toBe(1000)
  })
  it('keeps both when units cannot be combined, or one is checked, or lists differ', () => {
    expect(collapseDuplicates([row({ id: 'a', qty: 1, unit: 'kg' }), row({ id: 'b', qty: 1, unit: 'can' })], 9).removed).toEqual([])
    expect(collapseDuplicates([row({ id: 'a' }), row({ id: 'b', checked: 1 })], 9).removed).toEqual([])
    expect(collapseDuplicates([row({ id: 'a' }), row({ id: 'b', list_id: 'M' })], 9).removed).toEqual([])
    expect(collapseDuplicates([row({ id: 'a' }), row({ id: 'b', deleted: 1 })], 9).removed).toEqual([])
  })
  it('a missing quantity adopts the other one', () => {
    const r = collapseDuplicates([row({ id: 'a' }), row({ id: 'b', qty: 3, created_at: 200 })], 9)
    expect(r.rows.find((x) => x.id === 'a')?.qty).toBe(3)
  })
})
