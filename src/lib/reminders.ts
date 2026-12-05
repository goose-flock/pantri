// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The one place that talks to the phone's notification scheduler (expo-notifications). Local notifications only: nothing
 * is sent anywhere, no server, no push token. Every function is safe to call when notifications are not available.
 */
import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { AndroidImportance, SchedulableTriggerInputTypes } from 'expo-notifications'
import type { PlannedReminder } from '../domain/pantry'

export type ReminderPermission = 'granted' | 'undetermined' | 'denied'

const CHANNEL = 'expiry'

export async function reminderPermission(): Promise<ReminderPermission> {
  try {
    const p = await Notifications.getPermissionsAsync()
    if (p.granted) return 'granted'
    return p.canAskAgain ? 'undetermined' : 'denied'
  } catch {
    return 'denied'
  }
}

/** Asks once (Android 13 and later show the system prompt); returns where it ended up. */
export async function askReminderPermission(): Promise<ReminderPermission> {
  try {
    await ensureChannel()
    const p = await Notifications.requestPermissionsAsync()
    if (p.granted) return 'granted'
    return p.canAskAgain ? 'undetermined' : 'denied'
  } catch {
    return 'denied'
  }
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Use soon',
    description: 'A reminder before something in your pantry goes off',
    importance: AndroidImportance.DEFAULT,
  })
}

/** Replaces every scheduled reminder with these (Pantri schedules nothing else). With no permission it only clears. */
export async function scheduleReminders(planned: readonly PlannedReminder[]): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync()
    if (planned.length === 0 || (await reminderPermission()) !== 'granted') return
    await ensureChannel()
    for (const r of planned) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.body },
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      })
    }
  } catch {
    // a phone that will not schedule just shows no reminders; the pantry itself is unaffected
  }
}

/** Show a reminder that arrives while the app is open. */
export function showRemindersInApp(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  })
}
