// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Android text share target's native side: the text of an ACTION_SEND text/plain intent.
 * Without the native module (web, tests, a build
 * without it) both functions say "nothing": null and a no-op subscription. Import it only from
 * src/features/incoming/useIncomingText.ts (the native-import guard test enforces it).
 */
import { requireOptionalNativeModule } from 'expo'

interface Subscription {
  remove(): void
}

interface Native {
  getInitialText(): string | null
  addListener(event: 'onText', cb: (e: { text: string }) => void): Subscription
}

const native: Native | null = requireOptionalNativeModule<Native>('PantriShareIn')

/** The shared text the app was opened with, once (the intent is consumed), or null. */
export async function getInitialText(): Promise<string | null> {
  return native ? native.getInitialText() : null
}

/** Calls `cb` with text shared while the app is open (a new intent). */
export function addTextListener(cb: (text: string) => void): Subscription {
  if (!native) return { remove() {} }
  return native.addListener('onText', (e) => cb(e.text))
}
