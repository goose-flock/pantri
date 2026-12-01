// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { COMPOUNDS, compoundKey, isCompound } from './compounds'
import { parseBulk, splitAnd } from './parse'

const names = (text: string) => parseBulk(text).items.map((i) => i.name)

describe('dictation split', () => {
  it('splits "milk and eggs and bread" into three items', () => {
    expect(names('milk and eggs and bread')).toEqual(['milk', 'eggs', 'bread'])
  })
  it('keeps amounts: "milk 2l and eggs 12"', () => {
    const r = parseBulk('milk 2l and eggs 12').items
    expect(r.map((i) => [i.name, i.qty, i.unit])).toEqual([['milk', 2, 'l'], ['eggs', 12, null]])
  })
  it('splits on "&" and is case-insensitive', () => {
    expect(names('salt & pepper')).toEqual(['salt', 'pepper'])
    expect(names('Milk AND Eggs')).toEqual(['Milk', 'Eggs'])
  })
  it('works together with commas and new lines', () => {
    expect(names('milk and eggs, bread\nbutter & jam')).toEqual(['milk', 'eggs', 'bread', 'butter', 'jam'])
  })
  it.each(['mac and cheese', 'half and half', 'Half & Half', "ben & jerry's", 'fish and chips', 'salt and vinegar crisps'])('keeps the compound "%s" whole', (c) => {
    expect(names(c)).toEqual([c])
  })
  it('keeps a compound whole with an amount around it, and splits around it', () => {
    expect(parseBulk('2 mac and cheese').items.map((i) => [i.name, i.qty])).toEqual([['mac and cheese', 2]])
  })
  it('does not split inside parentheses', () => {
    const r = parseBulk('pasta (salt and pepper)').items
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ name: 'pasta', note: 'salt and pepper' })
  })
  it('never makes empty items: "and" alone or at an edge', () => {
    expect(splitAnd('and')).toEqual(['and'])
    expect(splitAnd('milk and')).toEqual(['milk'])
    expect(splitAnd('and milk')).toEqual(['milk'])
    expect(splitAnd('& milk & ')).toEqual(['milk'])
    expect(parseBulk('and').items.every((i) => i.name.length > 0)).toBe(true)
    expect(parseBulk('milk and and eggs').items.every((i) => i.name.length > 0)).toBe(true)
  })
  it('only splits whole words: "sandwich", "candy bar", "bandages"', () => {
    expect(names('sandwich, candy bar, bandages')).toEqual(['sandwich', 'candy bar', 'bandages'])
    expect(names('sand and gravel')).toEqual(['sand', 'gravel'])
  })
  it('does not split Spanish " y "', () => {
    expect(names('arroz y frijoles')).toEqual(['arroz y frijoles'])
  })
  it("reads Recpy's week text as four items with amount, unit and note", () => {
    const r = parseBulk('500 g flour\n2 onions\n1 bunch parsley (optional)\nsalt').items
    expect(r.map((i) => [i.name, i.qty, i.unit, i.note])).toEqual([
      ['flour', 500, 'g', null],
      ['onions', 2, null, null],
      ['parsley', 1, 'bunch', 'optional'],
      ['salt', null, null, null],
    ])
  })
})

describe('compounds', () => {
  it('the list holds the known compound names, normalised', () => {
    for (const c of ['half and half', 'mac and cheese', 'macaroni and cheese', 'fish and chips', 'ben and jerrys', 'head and shoulders']) expect(COMPOUNDS.has(c)).toBe(true)
    for (const c of COMPOUNDS) expect(compoundKey(c)).toBe(c)
  })
  it('isCompound reads "&" as "and"', () => {
    expect(isCompound('Head & Shoulders')).toBe(true)
    expect(isCompound('salt and pepper')).toBe(false)
  })
})

describe('compounds inside a longer entry', () => {
  it('splits around a compound and keeps it whole', () => {
    expect(names('half and half and milk')).toEqual(['half and half', 'milk'])
    expect(names('eggs & mac and cheese & ben & jerry\'s')).toEqual(['eggs', 'mac and cheese', "ben & jerry's"])
    expect(names('salt and vinegar crisps and cola')).toEqual(['salt and vinegar crisps', 'cola'])
  })
})
