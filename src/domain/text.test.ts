// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { canonicalKey, normalizeName } from './text'

describe('normalizeName: every script keeps its identity', () => {
  it('still folds Latin accents and punctuation', () => {
    expect(normalizeName('Piña  Colada!')).toBe('pina colada')
    expect(normalizeName('Crème fraîche')).toBe('creme fraiche')
  })
  it.each(['хлеб', 'молоко', 'ψωμί', '牛乳', 'خبز', 'दूध'])('%s has a non-empty key', (n) => {
    expect(canonicalKey(n)).not.toBe('')
  })
  it('different non-Latin names get different keys', () => {
    expect(canonicalKey('хлеб')).not.toBe(canonicalKey('молоко'))
    expect(canonicalKey('牛乳')).not.toBe(canonicalKey('パン'))
  })
  it('keeps meaningful marks of other scripts (й is not и)', () => {
    expect(normalizeName('й')).not.toBe(normalizeName('и'))
  })
  it('a name with no letters or digits is empty', () => {
    expect(canonicalKey('🍎')).toBe('')
  })
})
