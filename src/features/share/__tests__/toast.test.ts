// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { overwriteMessage } from '../toast'

describe('overwriteMessage', () => {
  it('names the item and its new amount', () => {
    expect(overwriteMessage([{ name: 'eggs', qty: 10, unit: null }])).toBe('Eggs changed to 10 on another phone.')
    expect(overwriteMessage([{ name: 'milk', qty: 2, unit: 'l' }])).toBe('Milk changed to 2 L on another phone.')
  })
  it('says less when there is no amount, and counts when several changed', () => {
    expect(overwriteMessage([{ name: 'eggs', qty: null, unit: null }])).toBe('Eggs changed on another phone.')
    expect(overwriteMessage([{ name: 'a', qty: 1, unit: null }, { name: 'b', qty: 1, unit: null }])).toBe('2 items changed on another phone.')
    expect(overwriteMessage([])).toBeNull()
  })
})
