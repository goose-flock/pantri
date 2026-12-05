// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The one place that talks to the phone's reminder scheduler (modules/pantri-reminders: AlarmManager and NotificationManager
 * on Android). Local notifications only: nothing is sent anywhere, no server, no push token, no Firebase. Every function is
 * safe to call when notifications are not available.
 */
import * as Native from '../../modules/pantri-reminders'
import type { PlannedReminder } from '../domain/pantry'

export type ReminderPermission = 'granted' | 'undetermined' | 'denied'

function toPermission(p: Native.NativePermission): ReminderPermission {
  if (p.granted) return 'granted'
  return p.canAskAgain ? 'undetermined' : 'denied'
}

export async function reminderPermission(): Promise<ReminderPermission> {
  try {
    return toPermission(await Native.permission())
  } catch {
    return 'denied'
  }
}

/** Asks once (Android 13 and later show the system prompt); returns where it ended up. */
export async function askReminderPermission(): Promise<ReminderPermission> {
  try {
    return toPermission(await Native.askPermission())
  } catch {
    return 'denied'
  }
}

/** Replaces every scheduled reminder with these (Pantri schedules nothing else). With no permission it only clears. */
export async function scheduleReminders(planned: readonly PlannedReminder[]): Promise<void> {
  try {
    if (planned.length === 0 || (await reminderPermission()) !== 'granted') {
      await Native.replaceAll([])
      return
    }
    await Native.replaceAll(planned.map((r) => ({ at: r.at, title: r.title, body: r.body })))
  } catch {
    // a phone that will not schedule just shows no reminders; the pantry itself is unaffected
  }
}

/** A reminder that arrives while the app is open is shown by the system like any other, so there is nothing to set up. */
export function showRemindersInApp(): void {}
