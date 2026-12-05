// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { LOOK_KEY } from '@goose/tokens'

/** Keys of the local key/value state (repos.local). */
export const LOCAL = {
  /** id of the list the phone shows; resolved by resolveCurrentList */
  currentList: 'ui.currentList',
  /** this phone's id for shared lists, created once */
  deviceId: 'device.id',
  /** the name shown to other phones on items this phone adds or ticks, at most 20 characters; absent = none */
  deviceName: 'device.name',
  /** haptic tick on tick (default true) */
  haptics: 'pref.haptics',
  /** keep the screen on while shopping (default true) */
  keepAwake: 'pref.keepAwake',
  /** Look: 'black' (default), 'paper' or 'phone'. The key the Flock's apps share. */
  look: LOOK_KEY,
  /** Pantry place per stock id, { [stockId]: 'fridge' | 'freezer' | 'cupboard' }; local only. Absent = the place the aisle gives. */
  stockPlaces: 'pref.stockPlaces',
  /** Pantry expiry reminders: { on, daysBefore, hour } (local notifications, this phone only) */
  expiryReminder: 'pref.expiryReminder',
  /** first-run hint under the Slip grid, shown once */
  hintSlip: 'hint.slip',
  /** the pantry has offered the reminder permission once (Not now is an answer; the reminder sheet can still ask) */
  hintReminders: 'hint.reminders',
  /** hint under the current aisle in walk mode, shown once */
  hintWalk: 'hint.walk',
  /** the walk session of a list (WalkState) */
  walk: (listId: string) => `walk.${listId}`,
  /** the senders (package:certificate) the person accepted once, for flock-link */
  flockAccepted: 'pref.flockAccepted',
  /** events held until the person answers the accept question */
  flockPending: 'pref.flockPending',
  /** unsent text of the writing view for a list */
  draft: (listId: string) => `draft.${listId}`,
} as const
