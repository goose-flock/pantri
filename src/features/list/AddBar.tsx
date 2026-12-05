// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@goose/ui-native'
import { fontFamily, gutter } from '@goose/tokens'

/** The add bar: a 56 px pill-shaped button, not a field. A tap opens the writing view with the keyboard up. */
export function AddBar({ empty, onPress, withSlab, label, emptyLabel }: { empty: boolean; onPress: () => void; /** a slab sits right under it: no safe-area padding of its own */ withSlab?: boolean; /** what the bar says (and a screen reader hears) instead of "Add to the list" */ label?: string; /** the same when there is nothing yet */ emptyLabel?: string }) {
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  const placeholder = empty ? (emptyLabel ?? 'Add milk, eggs and bread') : (label ?? 'Add to the list')
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: withSlab ? 16 : Math.max(insets.bottom, 16) + 8, backgroundColor: palette.ground }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? 'Add to the list'}
        onPress={onPress}
        style={({ pressed }) => ({
          height: 56,
          borderRadius: 28,
          borderWidth: 1,
          borderColor: palette.hair,
          backgroundColor: pressed ? palette.hair2 : 'transparent',
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 22,
          gap: 14,
        })}
      >
        <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 24, lineHeight: 28, color: palette.ink2, includeFontPadding: false }}>+</Text>
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink3, includeFontPadding: false }}>
          {placeholder}
        </Text>
      </Pressable>
    </View>
  )
}
