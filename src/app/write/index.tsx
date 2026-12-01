// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Redirect } from 'expo-router'

/** pantri://write (the launcher shortcut) opens the writing view for the current list. */
export default function WriteCurrent() {
  return <Redirect href="/write/current" />
}
