// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

// /app-icon: the three launcher icon sets, one tap switches (@goose/app-icons).
import { View } from 'react-native'
import { AppIconPicker, type AppIconSet } from '@goose/app-icons'
import { Screen } from '@goose/ui-native'
import { ICON_NOTE, ICON_SETS } from './iconSets'
import { Header, goBack } from './parts'

const PREVIEWS = {
  clay: require('../../../assets/icons/clay/preview.png'),
  cutout: require('../../../assets/icons/cutout/preview.png'),
  monogram: require('../../../assets/icons/monogram/preview.png'),
} as const

const SETS: AppIconSet[] = ICON_SETS.map((s) => ({ ...s, preview: PREVIEWS[s.id] }))

export default function AppIconScreen() {
  return (
    <Screen mode="theme" scroll>
      <Header title="App icon" action={{ label: 'Back', onPress: goBack }} />
      <View style={{ marginTop: 24 }}>
        <AppIconPicker sets={SETS} note={ICON_NOTE} />
      </View>
      <View style={{ height: 32 }} />
    </Screen>
  )
}
