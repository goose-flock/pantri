// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState } from 'react'

/**
 * Loads something async when a screen opens and again after `reload()`. The state is only set from the promise's callback,
 * never synchronously in the effect.
 */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): { data: T | null; failed: boolean; reload(): void } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false })
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (data) => live && setState({ data, failed: false }),
      () => live && setState((s) => ({ ...s, failed: true })),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, ...deps])
  return { ...state, reload: () => setN((x) => x + 1) }
}
