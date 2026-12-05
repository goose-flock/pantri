// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { LOOK_KEY, parseLook } from '@goose/tokens'
import { setup } from '../../../data/__tests__/helpers'
import { LOCAL } from '../../../data/keys'
import { LOOK_OPTIONS, loadLook, saveLook } from '../look'

describe('the Look setting', () => {
  it('is stored under flock.look', () => {
    expect(LOCAL.look).toBe('flock.look')
    expect(LOCAL.look).toBe(LOOK_KEY)
  })
  it('is Black on a phone that never chose, and for a value it does not know', async () => {
    const { repos } = await setup()
    expect(await loadLook(repos)).toBe('black')
    expect(parseLook('system')).toBe('black') // the old Appearance values do not carry over
    expect(parseLook('dark')).toBe('black')
    expect(parseLook(undefined)).toBe('black')
  })
  it('keeps Paper and Like phone once chosen, and goes back to Black', async () => {
    const { repos } = await setup()
    await saveLook(repos, 'paper')
    expect(await repos.local.get('flock.look', null)).toBe('paper')
    expect(await loadLook(repos)).toBe('paper')
    await saveLook(repos, 'phone')
    expect(await loadLook(repos)).toBe('phone')
    await saveLook(repos, 'black')
    expect(await loadLook(repos)).toBe('black')
  })
  it('offers Black (first, the default), Paper and Like phone', () => {
    expect(LOOK_OPTIONS.map((o) => [o.value, o.label])).toEqual([['black', 'Black'], ['paper', 'Paper'], ['phone', 'Like phone']])
  })
})
