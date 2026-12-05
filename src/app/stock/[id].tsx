// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router'
import { StockEditScreen } from '../../features/pantry/StockEditScreen'

export default function EditStock() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <StockEditScreen id={String(id)} />
}
