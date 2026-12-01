// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Small app-level controls shared by Slip, walk mode and the sheets. Built only from the kit's Label, tokens and the
 * theme: the design draws pills and text buttons in expanded caps, which the kit's Pill (a medium-weight word) does not.
 * No icon-only control anywhere.
 */
import type { ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { Label, useTheme, type Tone } from '@goose/ui-native'
import { radius, target } from '@goose/tokens'

export interface CapsPillProps {
  label: string
  onPress?: () => void
  /** the selected pill: inverted ink */
  inverted?: boolean
  height?: 44 | 56
  trailing?: ReactNode
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}

/** A 44 px pill with an expanded-caps label (the store chip, ADD STAPLES, the aisle pills, + ADD). */
export function CapsPill({ label, onPress, inverted, height = target.min, trailing, accessibilityLabel, style }: CapsPillProps) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={inverted === undefined ? undefined : { selected: inverted }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height,
          minWidth: target.min,
          paddingHorizontal: 18,
          borderRadius: radius.half(height),
          borderWidth: 1,
          borderColor: inverted ? palette.invBg : palette.hair,
          backgroundColor: inverted ? palette.invBg : pressed ? palette.hair2 : 'transparent',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        },
        style,
      ]}
    >
      <Label color={inverted ? palette.invFg : palette.ink} numberOfLines={1}>
        {label}
      </Label>
      {trailing}
    </Pressable>
  )
}

export interface LabelButtonProps {
  label: string
  onPress?: () => void
  tone?: Tone
  accessibilityLabel?: string
  align?: 'left' | 'right'
  style?: StyleProp<ViewStyle>
}

/** A text button: a caps label on a 44 px target (MORE, CANCEL, SHOW, JUMP, EDIT, REMOVE). */
export function LabelButton({ label, onPress, tone = 'ink2', accessibilityLabel, align = 'right', style }: LabelButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={4}
      style={[{ minHeight: target.min, minWidth: target.min, justifyContent: 'center', alignItems: align === 'right' ? 'flex-end' : 'flex-start' }, style]}
    >
      <Label tone={tone}>{label}</Label>
    </Pressable>
  )
}

/** A full-width hairline. */
export function Hair({ strong, style }: { strong?: boolean; style?: StyleProp<ViewStyle> }) {
  const { palette } = useTheme()
  return <View style={[{ height: 1, backgroundColor: strong ? palette.hair : palette.hair2 }, style]} />
}

export interface CapsSegmentedProps<T extends string> {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  accessibilityLabel?: string
  /** segments as wide as their labels (inside a horizontal scroll) instead of equal shares */
  intrinsic?: boolean
}

/** A square segmented control with expanded-caps labels (`KEEP ON THE LIST | REMOVE`): the selected segment is inverted ink. */
export function CapsSegmented<T extends string>({ options, value, onChange, accessibilityLabel, intrinsic }: CapsSegmentedProps<T>) {
  const { palette } = useTheme()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={{ flexDirection: 'row', alignSelf: intrinsic ? 'flex-start' : 'stretch' }}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              ...(intrinsic ? { paddingHorizontal: 16 } : { flex: 1, paddingHorizontal: 8 }),
              minHeight: target.min,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderLeftWidth: i === 0 ? 1 : 0,
              borderColor: on ? palette.invBg : palette.hair,
              backgroundColor: on ? palette.invBg : 'transparent',
            }}
          >
            <Label color={on ? palette.invFg : palette.ink2} numberOfLines={1}>
              {o.label}
            </Label>
          </Pressable>
        )
      })}
    </View>
  )
}
