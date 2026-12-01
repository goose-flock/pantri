// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * `SHARED · 2 PHONES · SYNCED` and its error lines. Renders nothing for a local list, or when `hidden`, but
 * while mounted on a shared list it owns that list's sync loop (once on mount, 1.5 s after a write, every 15 s, not in the
 * background). A tap opens Share. After a sync in which another phone's edit won, a toast-line says what changed.
 */
import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Body, Label } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { statusText } from '../../share/messages'
import { useShareLoop } from '../../share'
import { overwriteMessage } from './toast'

export interface ShareStatusLineProps {
  listId: string
  /** Renders nothing but keeps the sync loop running (walk mode mounts it this way). */
  hidden?: boolean
  /** The list row already says it is shared (shareId set): draw the first state at once, before the sync state has loaded. */
  pending?: boolean
}

export function ShareStatusLine({ listId, hidden, pending }: ShareStatusLineProps) {
  const repos = useRepos()
  const { state } = useShareLoop(listId)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!state.overwrittenItems.length) return
    let live = true
    ;(async () => {
      const found = (await Promise.all(state.overwrittenItems.map((id) => repos.items.get(id)))).filter((i) => i !== null)
      const msg = overwriteMessage(found.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit })))
      if (live) setToast(msg)
    })().catch(() => {})
    const t = setTimeout(() => live && setToast(null), 4000)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [state.overwrittenItems, repos])

  if (hidden || (!state.shared && !pending)) return null
  const { text, error } = state.shared ? statusText(state.status, state.peers) : { text: 'SHARED · SYNCING', error: false }
  if (!text) return null
  return (
    <View>
      <Pressable
        onPress={() => router.push({ pathname: '/share/[listId]', params: { listId } })}
        accessibilityRole="button"
        accessibilityLabel={`${text}. Open sharing.`}
        hitSlop={8}
      >
        <Label tone={error ? 'warn' : 'ink2'} numberOfLines={error ? 3 : 1}>{text}</Label>
      </Pressable>
      {toast ? (
        <Body size="secondary" tone="ink2" accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>
          {toast}
        </Body>
      ) : null}
    </View>
  )
}
