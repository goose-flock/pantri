// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Text shared from another app through the Android share target. This is the only seam to
 * modules/pantri-share-in. Calls getInitialText() once on mount, subscribes to addTextListener for a share while the app is
 * open, and ignores empty text. Without the native module (web, tests) both say "nothing", so nothing is registered there.
 */
import { useEffect, useRef } from 'react'
import { addTextListener, getInitialText } from '../../../modules/pantri-share-in'
import { prepareIncoming } from './text'

export function useIncomingText(onText: (text: string) => void): void {
  // The handler may change between renders; the subscription must not.
  const handler = useRef(onText)
  useEffect(() => {
    handler.current = onText
  })

  useEffect(() => {
    let live = true
    const deliver = (raw: string | null | undefined) => {
      const text = prepareIncoming(raw)
      if (live && text) handler.current(text)
    }
    getInitialText().then(deliver, () => {})
    const sub = addTextListener(deliver)
    return () => {
      live = false
      sub.remove()
    }
  }, [])
}
