// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { separatorSegments } from '../separators'

const seps = (text: string, isCompound?: (e: string) => boolean) =>
  separatorSegments(text, isCompound).filter((s) => s.sep).map((s) => s.text)
const join = (text: string) => separatorSegments(text).map((s) => s.text).join('')

describe('separatorSegments', () => {
  it('marks commas, semicolons, and and &', () => {
    expect(seps('milk, eggs; bread and butter & jam')).toEqual([',', ';', 'and', '&'])
  })
  it('never loses or reorders text', () => {
    for (const t of ['', 'milk', 'milk, eggs\nbread and rolls', 'a , b ; c and d & e', '(salt and pepper), x', ' and ', ',,']) expect(join(t)).toBe(t)
  })
  it('does not mark inside brackets or a decimal comma', () => {
    expect(seps('parsley (salt and pepper, fresh)')).toEqual([])
    expect(seps('rice 1,5 kg')).toEqual([])
  })
  it('an "and" at the edge is not a separator', () => {
    expect(seps('and milk')).toEqual([])
    expect(seps('milk and')).toEqual([])
  })
  it('works line by line and case-insensitively', () => {
    expect(seps('milk AND eggs\nsalt And pepper')).toEqual(['AND', 'And'])
  })
  it('keeps a known compound whole when told', () => {
    const compound = (e: string) => e === 'mac and cheese'
    expect(seps('mac and cheese, milk and eggs', compound)).toEqual([',', 'and'])
    expect(seps('Mac & Cheese', compound)).toEqual([])
  })
  it('is empty for empty text', () => {
    expect(separatorSegments('')).toEqual([])
  })
})
