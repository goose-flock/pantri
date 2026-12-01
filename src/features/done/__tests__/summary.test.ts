// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { finishedLine, footnote, notHereSentence, walkMinutes, walkSentence } from '../summary'

describe('Shop done words', () => {
  it('rounds a walk down to whole minutes, and has no minutes for a shop that was not a walk', () => {
    expect(walkMinutes({ walk: true, startedAt: 0, finishedAt: 46 * 60_000 + 59_000 })).toBe(46)
    expect(walkMinutes({ walk: false, startedAt: 0, finishedAt: 60_000 })).toBeNull()
    expect(walkMinutes({ walk: true, startedAt: 10, finishedAt: 5 })).toBe(0)
  })
  it('says what was not here', () => {
    expect(notHereSentence([], false)).toBeNull()
    expect(notHereSentence(['Basmati rice'], false)).toBe('Basmati rice was not here. It stays on the list for next time.')
    expect(notHereSentence(['a', 'b'], false)).toBe('2 items were not here. They stay on the list for next time.')
    expect(notHereSentence(['Basmati rice'], true)).toBe('Basmati rice was not here and came off the list.')
    expect(notHereSentence(['a', 'b'], true)).toBe('2 items were not here and came off the list.')
  })
  it('the footnote counts the shops before this walk', () => {
    expect(footnote(3)).toBe('From this walk and your last 2 shops here. Your order only changes if you say yes.')
    expect(footnote(2)).toBe('From this walk and your last shop here. Your order only changes if you say yes.')
  })
  it('the sentences', () => {
    expect(walkSentence('Corner Market', 'Household', 'Frozen')).toBe('You walked Corner Market differently: Household before Frozen. Save this order?')
    expect(finishedLine(14)).toBe('Shop finished · 14 cleared')
  })
})
