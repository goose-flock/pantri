// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Result and state types of the share client, re-exported by ./index. */
export interface ShareResult {
  shareId: string
  /** six characters from the code alphabet */
  code: string
  rev: number
}

export interface JoinResult {
  /** the list that now exists on this phone, with the sharer's ids */
  listId: string
  code: string
}

export type ShareStatus = 'local' | 'idle' | 'syncing' | 'synced' | 'offline' | 'unauthorized' | 'gone' | 'full' | 'error'

export interface ShareSyncState {
  /** false for a local list */
  shared: boolean
  status: ShareStatus
  peers: number
  lastSyncAt: number | null
  /** the server revision last applied; changes when a sync brought something in, so the List re-reads listView */
  rev: number
  /** item ids whose local edit lost to another phone in the last sync */
  overwrittenItems: string[]
}
