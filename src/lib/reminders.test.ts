// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  permission: vi.fn(),
  askPermission: vi.fn(),
  replaceAll: vi.fn(),
}))
vi.mock('../../modules/pantri-reminders', () => native)

import { askReminderPermission, reminderPermission, scheduleReminders } from './reminders'

const plan = [{ at: 1_800_000_000_000, title: 'Use soon', body: 'Milk' }]

beforeEach(() => {
  native.permission.mockReset()
  native.askPermission.mockReset()
  native.replaceAll.mockReset().mockResolvedValue(undefined)
})

describe('lib/reminders', () => {
  it('maps the native answer to granted, undetermined (can ask) and denied (cannot)', async () => {
    native.permission.mockResolvedValueOnce({ granted: true, canAskAgain: true })
    expect(await reminderPermission()).toBe('granted')
    native.permission.mockResolvedValueOnce({ granted: false, canAskAgain: true })
    expect(await reminderPermission()).toBe('undetermined')
    native.permission.mockResolvedValueOnce({ granted: false, canAskAgain: false })
    expect(await reminderPermission()).toBe('denied')
    native.askPermission.mockResolvedValueOnce({ granted: true, canAskAgain: true })
    expect(await askReminderPermission()).toBe('granted')
  })

  it('a native failure is denied, never a throw', async () => {
    native.permission.mockRejectedValueOnce(new Error('no'))
    expect(await reminderPermission()).toBe('denied')
    native.askPermission.mockRejectedValueOnce(new Error('no'))
    expect(await askReminderPermission()).toBe('denied')
  })

  it('hands the plan to the phone when notifications are allowed', async () => {
    native.permission.mockResolvedValue({ granted: true, canAskAgain: true })
    await scheduleReminders(plan)
    expect(native.replaceAll).toHaveBeenCalledWith(plan)
  })

  it('with no permission, or an empty plan, it only clears', async () => {
    native.permission.mockResolvedValue({ granted: false, canAskAgain: false })
    await scheduleReminders(plan)
    expect(native.replaceAll).toHaveBeenLastCalledWith([])
    native.permission.mockResolvedValue({ granted: true, canAskAgain: true })
    await scheduleReminders([])
    expect(native.replaceAll).toHaveBeenLastCalledWith([])
  })

  it('a scheduling failure is swallowed', async () => {
    native.permission.mockResolvedValue({ granted: true, canAskAgain: true })
    native.replaceAll.mockRejectedValue(new Error('no'))
    await expect(scheduleReminders(plan)).resolves.toBeUndefined()
  })
})
