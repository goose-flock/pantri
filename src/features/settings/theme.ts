// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Applies the Look: forcing the colour scheme makes every useColorScheme() follow it. */
import { Appearance } from 'react-native'
import { resolveLook, type Look } from '@goose/tokens'

export function applyLook(look: Look): void {
  Appearance.setColorScheme(look === 'phone' ? 'unspecified' : resolveLook(look, null))
}
