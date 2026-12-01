// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Text that arrived from outside (the Android share target) and waits for the writing view. Set by
 * _layout.tsx; the writing view takes it on mount (keyboard down), or through `onPendingText` when it is already open.
 * In memory on purpose: a killed app has no pending text.
 */
let pending: string | null = null
const listeners = new Set<() => void>()

export function setPendingText(text: string): void {
  pending = text
  for (const l of [...listeners]) l()
}

/** Returns the waiting text once and clears it. */
export function takePendingText(): string | null {
  const t = pending
  pending = null
  return t
}

/** Called when text arrives; the listener decides whether to `takePendingText()` now. Returns the unsubscribe. */
export function onPendingText(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
