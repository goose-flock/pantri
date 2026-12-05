// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router'
import { EditItemScreen } from '../../features/item/EditItemScreen'

export default function EditItem() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <EditItemScreen id={String(id)} />
}
