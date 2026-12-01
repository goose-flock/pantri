// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { matchKey, planFromStock, planNeedsToList, planStockAfterTrip, type Ingredient, type StockLine } from './stockPlan'

const ing = (name: string, qty: number | null = null, unit: string | null = null): Ingredient => ({ name, qty, unit })
const st = (id: string, name: string, status: StockLine['status'], qty: number | null = null, unit: string | null = null): StockLine => ({ id, name, status, qty, unit })

describe('matchKey', () => {
  it('ignores plural and descriptors', () => {
    expect(matchKey('Fresh basil')).toBe(matchKey('basil'))
    expect(matchKey('large onions')).toBe(matchKey('onion'))
    expect(matchKey('chopped tomatoes')).toBe(matchKey('tomato'))
    expect(matchKey('olive oil')).not.toBe(matchKey('oil'))
    expect(matchKey('fresh')).toBe('fresh') // never empties a name
  })
})

describe('planFromStock', () => {
  it('adds everything when stock is empty', () => {
    const p = planFromStock([ing('rice', 200, 'g'), ing('onion', 2)], [])
    expect(p.toBuy).toHaveLength(2)
    expect(p.covered).toHaveLength(0)
    expect(p.lines.every((l) => l.action === 'add')).toBe(true)
  })
  it('covers an ingredient when stock amount is unknown ("I have rice")', () => {
    const p = planFromStock([ing('rice', 200, 'g')], [st('s1', 'Rice', 'have')])
    expect(p.toBuy).toEqual([])
    expect(p.covered.map((c) => c.name)).toEqual(['rice'])
  })
  it('subtracts a known amount and keeps the shortfall', () => {
    const p = planFromStock([ing('flour', 500, 'g')], [st('s1', 'flour', 'have', 0.2, 'kg')])
    expect(p.toBuy).toHaveLength(1)
    expect(p.toBuy[0]).toMatchObject({ name: 'flour', qty: 300, unit: 'g' })
    expect(p.lines[0].action).toBe('reduced')
  })
  it('covers fully when stock is enough', () => {
    const p = planFromStock([ing('flour', 500, 'g')], [st('s1', 'flour', 'have', 2, 'kg')])
    expect(p.toBuy).toEqual([])
    expect(p.lines[0].action).toBe('covered')
  })
  it('consumes stock across lines of one recipe', () => {
    const p = planFromStock([ing('onion', 2), ing('onion', 2)], [st('s1', 'onions', 'have', 3)])
    expect(p.lines.map((l) => l.action)).toEqual(['covered', 'reduced'])
    expect(p.toBuy).toHaveLength(1)
    expect(p.toBuy[0].qty).toBe(1)
  })
  it('uses "marked need" stock as not in stock', () => {
    const p = planFromStock([ing('milk', 1, 'l')], [st('s1', 'milk', 'need', 5, 'l')])
    expect(p.toBuy).toHaveLength(1)
    expect(p.toBuy[0].qty).toBe(1)
    expect(p.lines[0]).toMatchObject({ action: 'add', stockId: 's1' })
  })
  it('flags use-soon stock that a recipe uses', () => {
    const p = planFromStock([ing('spinach', 100, 'g')], [st('s1', 'spinach', 'soon', 200, 'g')])
    expect(p.usesSoon).toEqual(['s1'])
    expect(p.lines[0]).toMatchObject({ action: 'covered', usesSoon: true })
  })
  it('never hides an ingredient it cannot compare', () => {
    const p = planFromStock([ing('tomato', 400, 'g')], [st('s1', 'tomatoes', 'have', 2, 'can')])
    expect(p.lines[0].action).toBe('uncertain')
    expect(p.toBuy[0]).toMatchObject({ qty: 400, unit: 'g' })
  })
  it('covers an ingredient with no amount when in stock', () => {
    const p = planFromStock([ing('salt')], [st('s1', 'salt', 'have', 1, 'pack')])
    expect(p.covered).toHaveLength(1)
  })
  it('stock at zero does not cover', () => {
    const p = planFromStock([ing('flour', 500, 'g')], [st('s1', 'flour', 'have', 0, 'g')])
    expect(p.toBuy[0].qty).toBe(500)
  })
  it('does not mutate its inputs', () => {
    const stock = [st('s1', 'flour', 'have', 1, 'kg')]
    const ingredients = [ing('flour', 500, 'g')]
    const copy = JSON.stringify([stock, ingredients])
    planFromStock(ingredients, stock)
    expect(JSON.stringify([stock, ingredients])).toBe(copy)
  })
})

describe('planStockAfterTrip', () => {
  it('creates have rows for new things', () => {
    const r = planStockAfterTrip([{ name: 'rice', qty: 1, unit: 'kg', aisle: 'pantry' }], [])
    expect(r).toEqual([{ id: undefined, name: 'rice', status: 'have', qty: 1, unit: 'kg', aisle: 'pantry' }])
  })
  it('adds to what is on hand', () => {
    const r = planStockAfterTrip([{ name: 'rice', qty: 1, unit: 'kg', aisle: 'pantry' }], [st('s1', 'Rice', 'have', 500, 'g')])
    expect(r[0]).toMatchObject({ id: 's1', qty: 1.5, unit: 'kg' })
  })
  it('restarts a need row from the bought amount', () => {
    const r = planStockAfterTrip([{ name: 'milk', qty: 2, unit: 'l', aisle: 'dairy_eggs' }], [st('s1', 'milk', 'need', 9, 'l')])
    expect(r[0]).toMatchObject({ id: 's1', qty: 2, status: 'have' })
  })
  it('keeps the old amount when units cannot be added', () => {
    const r = planStockAfterTrip([{ name: 'tomato', qty: 2, unit: 'can', aisle: 'pantry' }], [st('s1', 'tomato', 'have', 500, 'g')])
    expect(r[0]).toMatchObject({ qty: 500, unit: 'g' })
  })
  it('merges the same thing bought on two lines', () => {
    const r = planStockAfterTrip(
      [{ name: 'eggs', qty: 6, unit: null, aisle: 'dairy_eggs' }, { name: 'Egg', qty: 6, unit: null, aisle: 'dairy_eggs' }],
      [],
    )
    expect(r).toHaveLength(1)
    expect(r[0].qty).toBe(12)
  })
})

describe('planNeedsToList', () => {
  it('lists need rows that are not on the list yet', () => {
    const stock = [
      { ...st('s1', 'milk', 'need', 2, 'l'), aisle: 'dairy_eggs' },
      { ...st('s2', 'rice', 'need'), aisle: 'pantry' },
      { ...st('s3', 'salt', 'have'), aisle: 'spices_sauces' },
    ]
    const r = planNeedsToList(stock, ['Rice'])
    expect(r).toEqual([{ stockId: 's1', name: 'milk', qty: 2, unit: 'l', aisle: 'dairy_eggs' }])
  })
})

describe('stock identity and used-up stock', () => {
  it('a trip buying "fresh basil" restocks the row the recipe matcher finds for "basil"', () => {
    const stock = [st('s1', 'basil', 'have', 1, 'bunch')]
    const ups = planStockAfterTrip([{ name: 'fresh basil', qty: 1, unit: 'bunch', aisle: 'produce' }], stock)
    expect(ups).toHaveLength(1)
    expect(ups[0]).toMatchObject({ id: 's1', qty: 2, unit: 'bunch' })
  })
  it('stock at 0 is not in stock', () => {
    const p = planFromStock([ing('rice', 200, 'g')], [st('s1', 'rice', 'have', 0, 'g')])
    expect(p.lines[0]).toMatchObject({ action: 'add', buy: { qty: 200, unit: 'g' } })
  })
  it('once an earlier line used the stock up, a later amount-less line is not "in stock"', () => {
    const p = planFromStock([ing('onion', 1), ing('onion')], [st('s1', 'onion', 'have', 1)])
    expect(p.lines[0].action).toBe('covered')
    expect(p.lines[1]).toMatchObject({ action: 'add', reason: 'none left in stock' })
  })
})
