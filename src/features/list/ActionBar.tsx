// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect } from 'react'
import { Text, View } from 'react-native'
import { UndoBar, useTheme } from '@goose/ui-native'
import { fontFamily, gutter, target } from '@goose/tokens'
import type { Bar } from './useList'

const TOAST_MS = 3000
const ERROR_MS = 4000

/**
 * The line above the add bar (Slip) or the slab (walk mode): the 5 s Undo bar for a tick, an untick, a Not here, a removal
 * or a finish; a 3 s toast for "Added 14 · Milk to 2 L"; a red line when a write failed.
 */
export function ActionBar({ bar, onClear, skipUndo }: { bar: Bar | null; onClear: (token: number) => void; /** the slab shows the Undo itself */ skipUndo?: boolean }) {
  const { palette } = useTheme()
  const token = bar?.token
  const quiet = bar && bar.kind !== 'undo'
  useEffect(() => {
    if (!quiet || token == null) return
    const t = setTimeout(() => onClear(token), bar.kind === 'error' ? ERROR_MS : TOAST_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, quiet])
  if (!bar) return null
  if (bar.kind === 'undo') {
    if (skipUndo) return null
    return <UndoBar label={bar.text} token={bar.token} onUndo={() => { void bar.run?.(); onClear(bar.token) }} onExpire={() => onClear(bar.token)} />
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ height: target.min + 4, backgroundColor: palette.raise, borderTopWidth: 1, borderTopColor: palette.hair, justifyContent: 'center', paddingHorizontal: gutter }}
    >
      <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 15, color: bar.kind === 'error' ? palette.warn : palette.ink2, includeFontPadding: false }}>{bar.text}</Text>
    </View>
  )
}
