// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { AISLES } from './categories'
import { allKeywords, categorise, classify } from './categorise'
import { canonicalKey } from './text'

describe('keyword table', () => {
  const en = allKeywords(['en'])
  it('has 300+ English entries in every real aisle', () => {
    expect(en.length).toBeGreaterThanOrEqual(300)
    for (const a of AISLES) if (a !== 'other') expect(en.some((k) => k.aisle === a)).toBe(true)
  })

  it('has no phrase in two different aisles', () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    for (const k of allKeywords()) {
      const key = canonicalKey(k.phrase)
      const prev = seen.get(key)
      if (prev && prev !== k.aisle) clashes.push(`${k.phrase}: ${prev} vs ${k.aisle}`)
      seen.set(key, k.aisle)
    }
    expect(clashes).toEqual([])
  })

  it('every entry categorises to its own aisle (no keyword is shadowed by another)', () => {
    const wrong = allKeywords()
      .map((k) => ({ ...k, got: classify(k.phrase) }))
      .filter((k) => k.got !== k.aisle)
      .map((k) => `${k.phrase}: want ${k.aisle}, got ${k.got}`)
    expect(wrong).toEqual([])
  })
})

describe('golden set (realistic shopping text)', () => {
  const gold: Array<[string, string]> = [
    // produce
    ['Bananas', 'produce'], ['cherry tomatoes', 'produce'], ['baby spinach', 'produce'], ['red onions', 'produce'],
    ['Avocado', 'produce'], ['sweet potatoes', 'produce'], ['broccoli', 'produce'], ['mixed salad leaves', 'produce'],
    ['fresh basil', 'produce'], ['fresh thyme', 'produce'], ['garlic', 'produce'], ['2 lemons', 'produce'],
    ['peppers', 'produce'], ['green beans', 'produce'], ['mushrooms', 'produce'], ['courgettes', 'produce'],
    // meat and fish
    ['chicken breast', 'meat_seafood'], ['minced beef', 'meat_seafood'], ['salmon fillets', 'meat_seafood'],
    ['bacon', 'meat_seafood'], ['prawns', 'meat_seafood'], ['pork chops', 'meat_seafood'], ['beef burgers', 'meat_seafood'],
    ['fresh tuna steak', 'meat_seafood'], ['smoked salmon', 'meat_seafood'],
    // dairy
    ['Milk', 'dairy_eggs'], ['semi-skimmed milk', 'dairy_eggs'], ['free-range eggs', 'dairy_eggs'], ['Greek yogurt', 'dairy_eggs'],
    ['cheddar', 'dairy_eggs'], ['cream cheese', 'dairy_eggs'], ['oat milk', 'dairy_eggs'], ['butter', 'dairy_eggs'],
    ['sour cream', 'dairy_eggs'], ['chocolate milk', 'dairy_eggs'], ['tofu', 'dairy_eggs'],
    // bakery
    ['sourdough bread', 'bakery'], ['bagels', 'bakery'], ['tortilla wraps', 'bakery'], ['croissants', 'bakery'],
    ['burger buns', 'bakery'], ['garlic bread', 'bakery'],
    // frozen
    ['ice cream', 'frozen'], ['frozen peas', 'frozen'], ['frozen chicken', 'frozen'], ['fish fingers', 'frozen'],
    ['pizza', 'frozen'], ['oven chips', 'frozen'], ['frozen spinach', 'frozen'],
    // beverages
    ['sparkling water', 'beverages'], ['orange juice', 'beverages'], ['coffee beans', 'beverages'], ['green tea', 'beverages'],
    ['red wine', 'beverages'], ['ginger beer', 'beverages'], ['iced tea', 'beverages'], ['tonic water', 'beverages'],
    ['apple juice', 'beverages'], ['Coke Zero', 'beverages'],
    // snacks
    ['crisps', 'snacks'], ['tortilla chips', 'snacks'], ['dark chocolate', 'snacks'], ['salted peanuts', 'snacks'],
    ['digestive biscuits', 'snacks'], ['popcorn', 'snacks'], ['milk chocolate', 'snacks'], ['mixed nuts', 'snacks'],
    // pantry
    ['basmati rice', 'pantry'], ['spaghetti', 'pantry'], ['olive oil', 'pantry'], ['canned tomatoes', 'pantry'],
    ['chopped tomatoes', 'pantry'], ['peanut butter', 'pantry'], ['chicken stock', 'pantry'], ['tinned tuna', 'pantry'],
    ['red lentils', 'pantry'], ['cornflakes', 'pantry'], ['porridge oats', 'pantry'], ['coconut milk', 'pantry'],
    ['tomato soup', 'pantry'], ['black beans', 'pantry'], ['kidney beans', 'pantry'], ['tinned sweetcorn', 'pantry'],
    ['dried mango', 'snacks'], ['honey', 'pantry'], ['jam', 'pantry'], ['noodles', 'pantry'], ['canned chickpeas', 'pantry'],
    // spices and sauces
    ['salt', 'spices_sauces'], ['black pepper', 'spices_sauces'], ['soy sauce', 'spices_sauces'], ['ketchup', 'spices_sauces'],
    ['tomato sauce', 'spices_sauces'], ['mayonnaise', 'spices_sauces'], ['smoked paprika', 'spices_sauces'],
    ['balsamic vinegar', 'spices_sauces'], ['garlic powder', 'spices_sauces'], ['cumin', 'spices_sauces'],
    // baking
    ['plain flour', 'baking'], ['caster sugar', 'baking'], ['baking powder', 'baking'], ['vanilla extract', 'baking'],
    ['bread flour', 'baking'], ['cocoa powder', 'baking'], ['chocolate chips', 'baking'],
    // deli
    ['sliced ham', 'deli'], ['hummus', 'deli'], ['salami', 'deli'], ['rotisserie chicken', 'deli'],
    // household / care / baby / pet
    ['toilet paper', 'household'], ['washing up liquid', 'household'], ['bin bags', 'household'], ['dishwasher tablets', 'household'],
    ['kitchen roll', 'household'], ['toothpaste', 'personal_care'], ['shampoo', 'personal_care'], ['deodorant', 'personal_care'],
    ['paracetamol', 'personal_care'], ['nappies', 'baby_pet'], ['cat litter', 'baby_pet'], ['dog food', 'baby_pet'],
    // spanish seed
    ['leche', 'dairy_eggs'], ['huevos', 'dairy_eggs'], ['pollo', 'meat_seafood'], ['Plátanos', 'produce'],
    ['papel higiénico', 'household'], ['Pan integral', 'bakery'],
    // unknown stays other
    ['something odd', 'other'], ['', 'other'], ['   ', 'other'],
  ]
  it.each(gold)('%s -> %s', (name, want) => expect(classify(name)).toBe(want))
  it('has 100+ cases', () => expect(gold.length).toBeGreaterThanOrEqual(100))
})

describe('mechanics', () => {
  it('is plural and case insensitive', () => {
    expect(classify('TOMATOES')).toBe('produce')
    expect(classify('tomato')).toBe('produce')
    expect(classify('Cookies')).toBe(classify('cookie'))
    expect(classify('berries')).toBe(classify('berry'))
  })
  it('ignores accents and punctuation', () => {
    expect(classify('Crème fraîche!')).toBe('dairy_eggs')
    expect(classify('  half & half  ')).toBe('dairy_eggs')
  })
  it('prefers the longer phrase, then the later word', () => {
    expect(categorise('peanut butter')).toMatchObject({ aisle: 'pantry', matched: 'peanut butter' })
    expect(classify('apple juice')).toBe('beverages')
    expect(classify('chicken noodle soup')).toBe('pantry')
  })
  it('frozen modifier wins over the product aisle', () => {
    expect(categorise('frozen broccoli')).toMatchObject({ aisle: 'frozen', source: 'modifier' })
  })
  it('canned / tinned / dried move fresh things to the pantry', () => {
    expect(classify('canned peaches')).toBe('pantry')
    expect(classify('tinned salmon')).toBe('pantry')
    expect(classify('dried apricots')).toBe('pantry')
    expect(categorise('canned something unknown')).toMatchObject({ aisle: 'pantry', source: 'modifier' })
  })
  it('a user override beats the table', () => {
    const overrides = new Map([[canonicalKey('Milk'), 'pantry']])
    expect(categorise('milk', { overrides })).toEqual({ aisle: 'pantry', source: 'override' })
    expect(categorise('milks', { overrides }).aisle).toBe('pantry')
    expect(classify('oat milk', { overrides })).toBe('dairy_eggs')
  })
  it('respects the locale filter', () => {
    expect(classify('leche', { locales: ['en'] })).toBe('other')
    expect(classify('leche', { locales: ['es'] })).toBe('dairy_eggs')
  })
  it('falls back to other', () => {
    expect(categorise('zzzz')).toEqual({ aisle: 'other', source: 'default' })
  })
})

describe('Spanish staples', () => {
  it.each([
    ['pan', 'bakery'], ['leche', 'dairy_eggs'], ['huevos', 'dairy_eggs'], ['pollo', 'meat_seafood'], ['queso', 'dairy_eggs'],
    ['manzanas', 'produce'], ['arroz', 'pantry'], ['aceite', 'pantry'], ['cerveza', 'beverages'], ['platanos', 'produce'],
  ])('%s -> %s', (name, aisle) => {
    expect(categorise(name).aisle).toBe(aisle)
  })
})
