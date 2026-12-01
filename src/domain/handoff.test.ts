// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { decodeHandoffFragment, encodeHandoffFragment, parseHandoff } from './handoff'

const native = (o: Record<string, unknown> = {}) => ({
  v: 1, id: 'evt1', type: 'recpy.shopping_list', source: 'recpy', issuedAt: 1_700_000_000_000, listId: null,
  recipe: { id: 'r1', title: 'Carbonara', servings: 4, originalServings: 2, url: 'https://recpy.example/r/1' },
  items: [{ name: 'spaghetti', qty: 400, unit: 'g' }, { name: 'eggs', qty: 4 }, { name: 'pecorino', qty: 1, unit: 'pinch' }, { name: 'black pepper' }],
  ...o,
})

describe('parseHandoff: recpy.shopping_list', () => {
  it('accepts the native shape and normalises items', () => {
    const r = parseHandoff(native())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.event).toMatchObject({ id: 'evt1', source: 'recpy', listId: null, subtractStock: true })
    expect(r.event.recipe).toEqual({ id: 'r1', title: 'Carbonara', servings: 4, originalServings: 2, url: 'https://recpy.example/r/1' })
    expect(r.event.items[0]).toMatchObject({ name: 'spaghetti', qty: 400, unit: 'g' })
    expect(r.event.items[1]).toMatchObject({ name: 'eggs', qty: 4, unit: null })
    expect(r.event.items[2]).toMatchObject({ name: 'pecorino', qty: 1, unit: 'pinch', note: null }) // pinch is a named unit that only combines with itself
    expect(r.event.items[3]).toMatchObject({ name: 'black pepper', qty: null })
  })
  it('maps unit aliases', () => {
    const r = parseHandoff(native({ items: [{ name: 'milk', qty: 2, unit: 'Litres' }] }))
    expect(r.ok && r.event.items[0].unit).toBe('l')
  })
  it('honours subtractStock:false and a target list', () => {
    const r = parseHandoff(native({ subtractStock: false, listId: 'L1' }))
    expect(r.ok && r.event.subtractStock).toBe(false)
    expect(r.ok && r.event.listId).toBe('L1')
  })
  it('drops non-http recipe urls', () => {
    const r = parseHandoff(native({ recipe: { title: 'X', url: 'javascript:alert(1)' } }))
    expect(r.ok && r.event.recipe?.url).toBeUndefined()
  })
  it.each([
    ['not an object', 'x'],
    ['null', null],
    ['array', []],
    ['wrong version', native({ v: 2 })],
    ['no id', native({ id: '' })],
    ['id too long', native({ id: 'x'.repeat(101) })],
    ['no issuedAt', native({ issuedAt: 'now' })],
    ['no items', native({ items: [] })],
    ['items not array', native({ items: 'milk' })],
    ['too many items', native({ items: Array.from({ length: 201 }, (_, i) => ({ name: `i${i}` })) })],
    ['item without name', native({ items: [{ qty: 1 }] })],
    ['negative qty', native({ items: [{ name: 'a', qty: -1 }] })],
    ['NaN qty', native({ items: [{ name: 'a', qty: NaN }] })],
    ['string qty', native({ items: [{ name: 'a', qty: '2' }] })],
    ['bad listId', native({ listId: 5 })],
    ['unknown type', native({ type: 'evil.thing' })],
  ])('rejects %s', (_label, input) => {
    expect(parseHandoff(input).ok).toBe(false)
  })
})

describe('parseHandoff: legacy Pantri 1 shapes', () => {
  const base = { v: 1, id: 'g1', source: 'goosie', conversationId: 'c', issuedAt: 1 }
  it('recpy.add_to_pantri', () => {
    const r = parseHandoff({
      ...base, type: 'recpy.add_to_pantri',
      payload: { recipeId: 'r', recipeTitle: 'Soup', servings: 4, originalServings: 4, items: [{ name: 'leek', qty: 2 }] },
    })
    expect(r.ok && r.event).toMatchObject({ type: 'recpy.shopping_list', source: 'goosie', subtractStock: true, recipe: { id: 'r', title: 'Soup' } })
  })
  it('pantri.add_items does not subtract stock', () => {
    const r = parseHandoff({ ...base, type: 'pantri.add_items', payload: { listId: null, items: [{ name: 'milk' }], provenance: { recipeTitle: 'Pancakes' } } })
    expect(r.ok && r.event).toMatchObject({ subtractStock: false, recipe: { title: 'Pancakes' } })
  })
  it('nibbl.restock_pantri', () => {
    const r = parseHandoff({ ...base, type: 'nibbl.restock_pantri', payload: { insight: 'i', period: 'p', suggestedItems: [{ name: 'oats', reason: 'fibre' }] } })
    expect(r.ok && r.event.items[0].name).toBe('oats')
  })
  it('rejects a legacy event without payload or title', () => {
    expect(parseHandoff({ ...base, type: 'recpy.add_to_pantri' }).ok).toBe(false)
    expect(parseHandoff({ ...base, type: 'recpy.add_to_pantri', payload: { items: [{ name: 'a', qty: 1 }] } }).ok).toBe(false)
  })
})

describe('fragments', () => {
  it('round-trips, including non-ASCII names', () => {
    const ev = native({ items: [{ name: 'jalapeño', qty: 2 }, { name: '牛乳', qty: 1, unit: 'l' }] })
    const frag = encodeHandoffFragment(ev)
    expect(frag).toMatch(/^p=[A-Za-z0-9_-]+$/)
    for (const form of [frag, '#' + frag]) {
      const r = decodeHandoffFragment(form)
      expect(r.ok && r.event.items.map((i) => i.name)).toEqual(['jalapeño', '牛乳'])
    }
  })
  it('rejects garbage, oversize and empty', () => {
    expect(decodeHandoffFragment('').ok).toBe(false)
    expect(decodeHandoffFragment('p=%%%').ok).toBe(false)
    expect(decodeHandoffFragment('p=' + 'A'.repeat(20_001)).ok).toBe(false)
    expect(decodeHandoffFragment('q=abc').ok).toBe(false)
    expect(decodeHandoffFragment('p=' + btoa('not json')).ok).toBe(false)
  })
})
