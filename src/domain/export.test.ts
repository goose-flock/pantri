// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { csvCell, listTotals, toCsv, toText, type ExportItem } from './export'
import { parseBulk } from './parse'
import { completeAisleOrder } from './categories'

const it_ = (o: Partial<ExportItem> & { name: string }): ExportItem => ({
  qty: null, unit: null, aisle: 'other', note: null, priceCents: null, checked: false, unavailable: false, ...o,
})

const items: ExportItem[] = [
  it_({ name: 'milk', qty: 2, unit: 'l', aisle: 'dairy_eggs', priceCents: 249 }),
  it_({ name: 'apples', qty: 6, aisle: 'produce', note: 'Pink Lady', checked: true, priceCents: 300 }),
  it_({ name: 'rice', qty: 1.5, unit: 'kg', aisle: 'pantry' }),
  it_({ name: 'foil', aisle: 'household', unavailable: true }),
]

describe('csvCell', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('a\nb')).toBe('"a\nb"')
    expect(csvCell('plain')).toBe('plain')
  })
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('@x')).toBe("'@x")
    expect(csvCell('-cmd')).toBe("'-cmd")
    expect(csvCell('-5')).toBe('-5')
  })
})

describe('toCsv', () => {
  it('writes a header, CRLF rows, aisle order and price with two decimals', () => {
    const csv = toCsv(items)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('aisle,name,quantity,unit,checked,not_here,note,price,for')
    expect(lines[1]).toBe('Produce,apples,6,,yes,no,Pink Lady,3.00,')
    expect(lines[2]).toBe('Dairy & Eggs,milk,2,l,no,no,,2.49,')
    expect(lines.at(-1)).toBe('')
    expect(lines).toHaveLength(6)
  })
  it('follows a store order and labels', () => {
    const csv = toCsv(items, { aisleOrder: completeAisleOrder(['pantry', 'dairy_eggs']), aisleLabels: { pantry: 'Aisle 4' } })
    expect(csv.split('\r\n')[1].startsWith('Aisle 4,rice')).toBe(true)
  })
  it('can drop checked lines', () => {
    expect(toCsv(items, { includeChecked: false })).not.toContain('apples')
  })
  it('handles an empty list', () => {
    expect(toCsv([])).toBe('aisle,name,quantity,unit,checked,not_here,note,price,for\r\n')
  })
  it('keeps a hostile name harmless', () => {
    expect(toCsv([it_({ name: '=HYPERLINK("http://x","y")' })])).toContain(`"'=HYPERLINK(""http://x"",""y"")"`)
  })
})

describe('toText', () => {
  it('groups by aisle with checkboxes', () => {
    expect(toText(items)).toBe(
      ['Produce:', '- [x] 6 apples (Pink Lady)', '', 'Dairy & Eggs:', '- [ ] 2 l milk', '', 'Pantry:', '- [ ] 1.5 kg rice', '', 'Household:', '- [ ] foil', ''].join('\n'),
    )
  })
  it('can skip checkboxes and checked items, and add a title', () => {
    const t = toText(items, { checkboxes: false, includeChecked: false, title: 'Weekend' })
    expect(t.startsWith('Weekend\n\n')).toBe(true)
    expect(t).not.toContain('apples')
    expect(t).toContain('- 2 l milk')
  })
  it('is empty for an empty list', () => {
    expect(toText([])).toBe('')
  })
  it('round-trips through parseBulk (names, quantities, units, notes, aisles, checked)', () => {
    const tricky: ExportItem[] = [
      ...items,
      it_({ name: 'salt, fine', aisle: 'spices_sauces', note: 'the (blue) one, please' }),
      it_({ name: 'flour', qty: 0.5, unit: 'cup', aisle: 'baking' }),
    ]
    const back = parseBulk(toText(tricky)).items
    expect(back).toHaveLength(tricky.length)
    const byName = (n: string) => back.find((b) => b.name === n)!
    expect(byName('milk')).toMatchObject({ qty: 2, unit: 'l', aisle: 'dairy_eggs', checked: false })
    expect(byName('apples')).toMatchObject({ qty: 6, unit: null, note: 'Pink Lady', checked: true, aisle: 'produce' })
    expect(byName('rice')).toMatchObject({ qty: 1.5, unit: 'kg' })
    expect(byName('flour')).toMatchObject({ qty: 0.5, unit: 'cup' })
    expect(byName('foil').aisle).toBe('household')
    expect(byName('salt fine').note).toContain('blue')
  })
})

describe('listTotals', () => {
  it('counts states and prices', () => {
    expect(listTotals(items)).toEqual({
      count: 4, checked: 1, unavailable: 1, remaining: 2, priceCents: 549, basketCents: 300, pricedLines: 2, unpricedLines: 2,
    })
  })
  it('is zero for nothing', () => {
    expect(listTotals([])).toMatchObject({ count: 0, priceCents: 0, remaining: 0 })
  })
})
