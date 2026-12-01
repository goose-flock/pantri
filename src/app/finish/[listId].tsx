// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router'
import { FinishSheet } from '../../features/finish/FinishSheet'

export default function Finish() {
  const { listId } = useLocalSearchParams<{ listId: string }>()
  return <FinishSheet listId={String(listId)} />
}
