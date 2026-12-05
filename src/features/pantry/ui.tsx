// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Pressable, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Label, Mark, useTheme } from '@goose/ui-native'
import { target } from '@goose/tokens'
import { goBack } from '../settings/parts'

/** The List / Pantry switch in the header: two words, the one you are on underlined in ink. */
export function PantryTabs({ on }: { on: 'list' | 'pantry' }) {
  const { palette } = useTheme()
  const router = useRouter()
  const tab = (key: 'list' | 'pantry', label: string, go: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="tab"
      accessibilityState={{ selected: on === key }}
      accessibilityLabel={label}
      onPress={on === key ? undefined : go}
      style={{ minHeight: target.min, justifyContent: 'center' }}
    >
      <View style={{ paddingBottom: 3, borderBottomWidth: 2, borderBottomColor: on === key ? palette.ink : 'transparent' }}>
        <Label tone={on === key ? 'ink' : 'ink3'}>{label}</Label>
      </View>
    </Pressable>
  )
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
      <Mark size={16} />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        {tab('list', 'List', goBack)}
        {tab('pantry', 'Pantry', () => router.push('/pantry'))}
      </View>
    </View>
  )
}
