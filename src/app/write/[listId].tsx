// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router'
import { WriteScreen } from '../../features/write/WriteScreen'

export default function Write() {
  const { listId } = useLocalSearchParams<{ listId: string }>()
  return <WriteScreen listIdParam={String(listId ?? 'current')} />
}
