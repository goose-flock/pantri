// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The use-soon reminders' native side: AlarmManager + NotificationManager, local only (no push, no Firebase). Without the
 * native module (web, tests, a build without it) the phone cannot show reminders: permission says "not granted, cannot ask"
 * and scheduling does nothing. Import it only from src/lib/reminders.ts (the native-import guard test enforces it).
 */
import { requireOptionalNativeModule } from 'expo'

export interface NativePermission {
  granted: boolean
  canAskAgain: boolean
}

export interface NativeReminder {
  /** when to show, epoch ms */
  at: number
  title: string
  body: string
}

interface Native {
  permission(): Promise<NativePermission>
  askPermission(): Promise<NativePermission>
  replaceAll(items: NativeReminder[]): Promise<void>
}

const native: Native | null = requireOptionalNativeModule<Native>('PantriReminders')

const NONE: NativePermission = { granted: false, canAskAgain: false }

export const permission = async (): Promise<NativePermission> => (native ? native.permission() : NONE)
export const askPermission = async (): Promise<NativePermission> => (native ? native.askPermission() : NONE)
export const replaceAll = async (items: NativeReminder[]): Promise<void> => {
  if (native) await native.replaceAll(items)
}
