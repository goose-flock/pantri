import { describe, expect, it } from 'vitest'
import { spokenAmount } from '../format'

describe('spokenAmount', () => {
  it('uses the singular for one', () => {
    expect(spokenAmount(1, 'kg')).toBe('1 kilogram')
    expect(spokenAmount(400, 'g')).toBe('400 grams')
  })
  it('says what a bare count is', () => {
    expect(spokenAmount(8, null)).toBe('8 pieces')
    expect(spokenAmount(1, null)).toBe('1 piece')
  })
  it('is empty without an amount', () => {
    expect(spokenAmount(null, null)).toBe('')
  })
})
