// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useRef, useState, type ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { Label, useTheme } from '@goose/ui-native'

const PANEL = 96

/**
 * Swipe left for Not here: past 40% of the row's width, or a fling, the action fires and the row
 * closes again; the screen re-reads the list and draws the new state.
 */
export function SwipeRow({ children, onNotHere, style }: { children: ReactNode; onNotHere: () => void; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<SwipeableMethods>(null)
  const [w, setW] = useState(240)
  const { palette } = useTheme()
  return (
    <View style={style} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <ReanimatedSwipeable
        ref={ref}
        overshootRight={false}
        rightThreshold={w * 0.4}
        renderRightActions={() => (
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: PANEL, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.hair2 }}>
            <Label tone="ink2">Not here</Label>
          </View>
        )}
        onSwipeableOpen={() => {
          onNotHere()
          ref.current?.close()
        }}
      >
        <View style={{ backgroundColor: palette.ground }}>{children}</View>
      </ReanimatedSwipeable>
    </View>
  )
}
