// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Appearance setting: follow the phone (default), or force light or dark. Forcing the colour scheme makes every useColorScheme() follow it. */
import { Appearance } from 'react-native'

export type ThemePref = 'system' | 'light' | 'dark'

export const THEME_OPTIONS: readonly { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export const toThemePref = (v: unknown): ThemePref => (v === 'light' || v === 'dark' ? v : 'system')

export function applyTheme(pref: ThemePref): void {
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref)
}
