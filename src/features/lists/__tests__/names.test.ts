// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { dragTarget, dueChoices, moveId, nextListName } from '../names'
import { dueLabel } from '../../list/format'

describe('nextListName', () => {
  it('starts at List 2 and takes the next free number', () => {
    expect(nextListName(['Shopping list'])).toBe('List 2')
    expect(nextListName(['Shopping list', 'List 2', 'list 3'])).toBe('List 4')
    expect(nextListName(['List 2', ' LIST 3 '])).toBe('List 4')
  })
})

describe('dueChoices', () => {
  // Wed 18 Nov 2026, 10:00 local
  const wed = new Date(2026, 10, 18, 10, 0).getTime()
  it('today, tomorrow, Saturday, clear', () => {
    const c = dueChoices(wed)
    expect(c.map((x) => x.label)).toEqual(['Today 18:00', 'Tomorrow 9:00', 'Saturday 9:00', 'Clear'])
    expect(new Date(c[0].at!).getHours()).toBe(18)
    expect(new Date(c[1].at!).getDate()).toBe(19)
    expect(new Date(c[2].at!).getDay()).toBe(6)
    expect(new Date(c[2].at!).getDate()).toBe(21)
    expect(c[3].at).toBeNull()
  })
  it('leaves Saturday out when it is today or tomorrow', () => {
    const fri = new Date(2026, 10, 20, 10, 0).getTime()
    const sat = new Date(2026, 10, 21, 10, 0).getTime()
    expect(dueChoices(fri).map((x) => x.label)).toEqual(['Today 18:00', 'Tomorrow 9:00', 'Clear'])
    expect(dueChoices(sat).map((x) => x.label)).toEqual(['Today 18:00', 'Tomorrow 9:00', 'Clear'])
  })
  it('its chips read back through the header label', () => {
    const c = dueChoices(wed)
    expect(dueLabel(c[0].at!, wed)).toBe('DUE TODAY 18:00')
    expect(dueLabel(c[1].at!, wed)).toBe('DUE TOMORROW 9:00')
    expect(dueLabel(c[2].at!, wed)).toBe('DUE SAT 9:00')
  })
})

describe('drag to reorder', () => {
  it('rounds to whole rows and clamps', () => {
    expect(dragTarget(1, 80, 72, 4)).toBe(2)
    expect(dragTarget(1, 30, 72, 4)).toBe(1)
    expect(dragTarget(1, -200, 72, 4)).toBe(0)
    expect(dragTarget(2, 500, 72, 4)).toBe(3)
  })
  it('moves an id', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveId(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })
})
