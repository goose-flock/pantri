// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What the user reads when sharing fails. Pure. */
import type { ShareError } from './api'
import type { ShareStatus } from './types'

export type ShareAction = 'create' | 'join' | 'sync' | 'code'

export function messageForError(e: ShareError, action: ShareAction): string {
  if (e.kind === 'offline') return 'Sharing needs a connection. Your list works offline.'
  switch (e.status) {
    case 404:
      return action === 'join' ? 'No list with that code. Check the letters.' : 'Sharing stopped for this list.'
    case 409:
      return 'This list is shared with 10 phones already.'
    case 413:
      return 'Shared lists hold up to 300 items. Remove some to keep syncing.'
    case 429:
      return action === 'create' ? 'You can share 5 lists a day.' : 'Too many tries. Try again in an hour.'
    case 401:
      return 'This phone was away too long. Ask for the code again.'
    case 410:
      return 'Sharing stopped for this list.'
    default:
      return "pantri-api didn't answer. Try again."
  }
}

/** The status line's words. `error` is true for the red ones. */
export function statusText(status: ShareStatus, peers: number): { text: string; error: boolean } {
  const phones = `${peers} ${peers === 1 ? 'PHONE' : 'PHONES'}`
  switch (status) {
    case 'syncing':
      return { text: `SHARED · ${phones} · SYNCING`, error: false }
    case 'offline':
      return { text: "OFFLINE · SYNCS WHEN YOU'RE BACK", error: false }
    case 'unauthorized':
      return { text: 'This phone was away too long. Ask for the code again.', error: true }
    case 'gone':
      return { text: 'Sharing stopped for this list.', error: true }
    case 'full':
      return { text: 'Shared lists hold up to 300 items. Remove some to keep syncing.', error: true }
    case 'error':
      return { text: "pantri-api didn't answer. Try again.", error: true }
    case 'local':
      return { text: '', error: false }
    case 'idle':
      return { text: `SHARED · ${phones}`, error: false }
    default:
      return { text: `SHARED · ${phones} · SYNCED`, error: false }
  }
}
