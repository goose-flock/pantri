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

// One refresh at a time: scheduleReminders clears and then schedules, so two overlapping runs (the app opening while a
// save finishes) would both clear first and then both schedule, and every reminder would show twice.
let queue: Promise<void> = Promise.resolve()

/**
 * Plans the reminders from the stock and the setting and hands them to the phone. Call after any pantry change.
 * Best effort: a failure leaves the pantry alone and the next refresh tries again.
 */
export function refreshReminders(repos: Repos, now?: Date): Promise<void> {
  const run = queue.then(async () => {
    try {
      const prefs = await loadReminderPrefs(repos)
      await scheduleReminders(planReminders(await repos.stock.all(), prefs, now ?? new Date()))
    } catch {
      // nothing to show
    }
  })
  queue = run
  return run
}
