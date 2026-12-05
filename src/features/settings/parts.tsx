// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Small pieces the settings and store screens share: the header row, text actions, hairlines, notes and the error line. They are built
 * from the kit's Label, Body and theme; no kit code is copied.
 */
import type { ReactNode } from 'react'
import { Pressable, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { router } from 'expo-router'
import { Body, Label, Mark, useTheme, type Tone } from '@goose/ui-native'
import { fontFamily, target } from '@goose/tokens'

/** Back to where the screen was opened from; the List when there is nowhere to go back to. */
export function goBack(): void {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

/** A text-only button: a label in caps with a 44 px target. No icon-only controls anywhere. */
export function TextAction({ label, onPress, tone = 'ink2', accessibilityLabel, disabled, style }: { label: string; onPress(): void; tone?: Tone; accessibilityLabel?: string; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={[{ minHeight: target.min, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }, style]}
    >
      <Label tone={tone}>{label}</Label>
    </Pressable>
  )
}

/** The mark and a screen title in expanded caps, with one text action on the right (`CLOSE`, `BACK`). */
export function Header({ title, action, mark = true }: { title: string; action?: { label: string; onPress(): void }; mark?: boolean }) {
  return (
    <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
        {mark ? <Mark size={16} /> : null}
        <Label numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Label>
      </View>
      {action ? <TextAction label={action.label} onPress={action.onPress} /> : null}
    </View>
  )
}

export function Hairline({ ink, style }: { ink?: boolean; style?: StyleProp<ViewStyle> }) {
  const { palette } = useTheme()
  return <View style={[{ height: 1, backgroundColor: ink ? palette.ink : palette.hair }, style]} />
}

/** Secondary text. */
export function Note({ children, tone = 'ink2', style }: { children: ReactNode; tone?: Tone; style?: StyleProp<TextStyle> }) {
  return (
    <Body size="secondary" tone={tone} style={style}>
      {children}
    </Body>
  )
}

/** An error in red, read out when it appears. Only errors are red. */
export function ErrorLine({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Body size="secondary" tone="warn" accessibilityLiveRegion="polite" style={style}>
      {children}
    </Body>
  )
}

/** A single-line field in the kit's look: no box, a hairline under it (the writing view has no border either). */
export function Field({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  ...rest
}: {
  value: string
  onChangeText(t: string): void
  placeholder?: string
  accessibilityLabel: string
  autoFocus?: boolean
  maxLength?: number
  onSubmitEditing?(): void
  onBlur?(): void
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  returnKeyType?: 'done' | 'go' | 'next'
}) {
  const { palette } = useTheme()
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={palette.ink3}
      selectionColor={palette.ink3}
      cursorColor={palette.ink}
      selectionHandleColor={palette.ink}
      accessibilityLabel={accessibilityLabel}
      autoCorrect={false}
      style={{
        minHeight: target.min,
        borderBottomWidth: 1,
        borderBottomColor: palette.hair,
        paddingHorizontal: 0,
        color: palette.ink,
        fontFamily: fontFamily.wordRegular,
        fontSize: 17,
      }}
      {...rest}
    />
  )
}

/** The two sentences both Share and Join say about what leaves the phone. */
export const WHAT_IS_SHARED = "The list's name and due time, and each item as stored: name, amount, aisle, note, price, the recipe it came from, its tick and the name you set in Settings."
export const WHAT_IS_SHARED_MORE =
  'No account, phone number or location. The list sits on our server in plain text while it is shared; it is deleted there when the last phone leaves or after 30 days without use.'

export function WhatIsShared() {
  return (
    <View style={{ gap: 8 }}>
      <Label tone="ink2">What is shared</Label>
      <Body>{WHAT_IS_SHARED}</Body>
      <Note>{WHAT_IS_SHARED_MORE}</Note>
    </View>
  )
}
