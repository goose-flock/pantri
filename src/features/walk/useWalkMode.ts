// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState } from 'react'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import { hasWalk, isExpired, type WalkState } from './session'

/**
 * Sheets that open over the List (item, Finish, Lists) are dark while a walk is shown. This reads the walk session of the
 * list once, so the sheet picks 'black' or 'theme'. `listId` null (not known yet) is 'theme'.
 */
export function useWalkTheme(listId: string | null): 'black' | 'theme' {
  const repos = useRepos()
  const [mode, setMode] = useState<'black' | 'theme'>('theme')
  useEffect(() => {
    if (!listId) return
    let live = true
    void repos.local.get<WalkState | null>(LOCAL.walk(listId), null).then((s) => {
      if (live && s && hasWalk(s) && s.active && !isExpired(s, Date.now())) setMode('black')
    })
    return () => {
      live = false
    }
  }, [repos, listId])
  return mode
}
