// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router'
import { ItemSheet } from '../../features/item/ItemSheet'

export default function Item() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ItemSheet id={String(id)} />
}
