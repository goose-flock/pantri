// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { Screen } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { resolveCurrentList } from '../../data/current'
import { WalkScreen } from '../walk/WalkScreen'
import { SlipScreen } from './SlipScreen'
import { useList } from './useList'

/**
 * The List, the root screen: the last list used on this phone (local kv ui.currentList), as Slip,
 * or as walk mode while a walk session is on screen. It looks the current list up each time it gains focus, so a pick in
 * the Lists sheet shows at once.
 */
export function ListScreen() {
  const repos = useRepos()
  const [listId, setListId] = useState<string | null>(null)
  useFocusEffect(
    useCallback(() => {
      let live = true
      void resolveCurrentList(repos).then((l) => live && setListId((prev) => (prev === l.id ? prev : l.id)))
      return () => {
        live = false
      }
    }, [repos]),
  )
  if (!listId) return <Screen mode="theme" />
  return <ListBody key={listId} listId={listId} />
}

function ListBody({ listId }: { listId: string }) {
  const ctl = useList(listId)
  if (!ctl.view) return <Screen mode="theme" />
  return ctl.walking ? <WalkScreen ctl={ctl} /> : <SlipScreen ctl={ctl} />
}
