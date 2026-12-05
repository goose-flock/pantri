// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Applies the Look: forcing the colour scheme makes every useColorScheme() follow it. */
import { Appearance } from 'react-native'
import type { LookPref } from './look'

export function applyLook(look: LookPref): void {
  Appearance.setColorScheme(look === 'phone' ? 'unspecified' : look === 'paper' ? 'light' : 'dark')
}
