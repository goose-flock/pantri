// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * "The first action since Pantri came to the front": a flag that is true at a cold start and each time
 * the app returns from the background, and is cleared by the first action (tick, Not here, add, edit). It decides whether
 * a first tick with a store set starts a walk at once. Module state, because actions happen on several screens.
 */
import { AppState } from 'react-native'

let first = true
let started = false

/** Start listening to the app state; safe to call again. */
export function trackForeground(): void {
  if (started) return
  started = true
  let prev = AppState.currentState
  AppState.addEventListener('change', (s) => {
    if (s === 'active' && prev !== 'active') first = true
    prev = s
  })
}

export const isFirstAction = (): boolean => first
export const noteAction = (): void => {
  first = false
}
