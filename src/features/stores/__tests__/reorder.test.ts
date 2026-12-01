// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { moved, rowOffset, targetIndex } from '../reorder'

describe('dragging an aisle row', () => {
  it('lands on the row its centre passes, and never outside the list', () => {
    expect(targetIndex(2, 0, 56, 14)).toBe(2)
    expect(targetIndex(2, 27, 56, 14)).toBe(2)
    expect(targetIndex(2, 29, 56, 14)).toBe(3)
    expect(targetIndex(2, -120, 56, 14)).toBe(0)
    expect(targetIndex(2, 672, 56, 14)).toBe(13)
    expect(targetIndex(0, -500, 56, 14)).toBe(0)
  })
  it('the rows a held row passes make room', () => {
    // row 1 dragged down over row 4: rows 2, 3, 4 move up
    expect([0, 1, 2, 3, 4, 5].map((i) => rowOffset(i, 1, 4, 56))).toEqual([0, 0, -56, -56, -56, 0])
    // row 4 dragged up over row 1: rows 1, 2, 3 move down
    expect([0, 1, 2, 3, 4, 5].map((i) => rowOffset(i, 4, 1, 56))).toEqual([0, 56, 56, 56, 0, 0])
    expect([0, 1, 2].map((i) => rowOffset(i, 1, 1, 56))).toEqual([0, 0, 0])
  })
  it('moved gives the order after the drop', () => {
    expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(moved(['a', 'b'], 0, 9)).toEqual(['b', 'a'])
  })
})
