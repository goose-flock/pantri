// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Keep the screen on during a walk. The only importer of expo-keep-awake (native seam); it works on
 * the web through the Wake Lock API where the browser has one.
 */
import { useEffect } from 'react'

const TAG = 'pantri-walk'

export async function setKeepAwake(on: boolean): Promise<void> {
  try {
    const k = await import('expo-keep-awake')
    if (on) await k.activateKeepAwakeAsync(TAG)
    else await k.deactivateKeepAwake(TAG)
  } catch {
    // best effort: a screen that sleeps is not worth a crash
  }
}

/** Keeps the screen on while `on` and the setting allow it, and lets go when the screen goes away. */
export function useKeepAwakeWhile(on: boolean): void {
  useEffect(() => {
    if (!on) return
    void setKeepAwake(true)
    return () => {
      void setKeepAwake(false)
    }
  }, [on])
}
