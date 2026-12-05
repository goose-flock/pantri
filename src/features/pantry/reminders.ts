// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Repos } from '../../data/repo'
import { LOCAL } from '../../data/keys'
import { planReminders, toReminderPrefs, type ReminderPrefs } from '../../domain/pantry'
import { scheduleReminders } from '../../lib/reminders'

export async function loadReminderPrefs(repos: Repos): Promise<ReminderPrefs> {
  return toReminderPrefs(await repos.local.get<unknown>(LOCAL.expiryReminder, null))
}

export async function saveReminderPrefs(repos: Repos, p: ReminderPrefs): Promise<void> {
  await repos.local.set(LOCAL.expiryReminder, p)
  await refreshReminders(repos)
}

/** Plans the reminders from the stock and the setting and hands them to the phone. Call after any pantry change. */
export async function refreshReminders(repos: Repos, now: Date = new Date()): Promise<void> {
  const prefs = await loadReminderPrefs(repos)
  await scheduleReminders(planReminders(await repos.stock.all(), prefs, now))
}
