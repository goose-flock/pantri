// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Sharing a list by code: the client. The logic is in
 * ./client (against a `ShareApi`) and ./engine (the loop); this file binds them to the default server, hooks and AppState.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import Constants from 'expo-constants'
import type { Repos } from '../data/repo'
import { useRepos } from '../app/_db'
import { DEFAULT_API, httpApi, type ShareApi } from './api'
import { createShareWith, joinShareWith, leaveShareWith, rotateCodeWith } from './client'
import { LOCAL_STATE, ShareLoop } from './engine'
import type { JoinResult, ShareResult, ShareSyncState } from './types'

export type { JoinResult, ShareResult, ShareStatus, ShareSyncState } from './types'

/** Base URL: `https://pantri-api.gooseapps.eu`, overridable by `expo.extra.pantriApi` in app.json for local tests. */
function baseUrl(): string {
  const extra = (Constants.expoConfig?.extra ?? {}) as { pantriApi?: unknown }
  return typeof extra.pantriApi === 'string' && extra.pantriApi ? extra.pantriApi : DEFAULT_API
}

let api: ShareApi | null = null
const defaultApi = (): ShareApi => (api ??= httpApi(baseUrl()))

export async function createShare(repos: Repos, listId: string): Promise<ShareResult> {
  const res = await createShareWith(repos, defaultApi(), listId)
  const loop = loops.get(listId)?.loop
  await loop?.load()
  loop?.poke()
  return res
}

export function joinShare(repos: Repos, code: string): Promise<JoinResult> {
  return joinShareWith(repos, defaultApi(), code)
}

/** Best effort on the server when offline; always deletes the local link and sets `shareId: null`. The list stays. */
export async function leaveShare(repos: Repos, listId: string): Promise<void> {
  await leaveShareWith(repos, defaultApi(), listId)
  await loops.get(listId)?.loop.load()
}

export function rotateCode(repos: Repos, listId: string): Promise<string> {
  return rotateCodeWith(repos, defaultApi(), listId)
}

// ── The loops ───────────────────────────────────────────────────────────────

const loops = new Map<string, { loop: ShareLoop; repos: Repos }>()

function loopFor(repos: Repos, listId: string): ShareLoop {
  const cur = loops.get(listId)
  if (cur && cur.repos === repos) return cur.loop
  const loop = new ShareLoop(repos, defaultApi(), listId)
  loops.set(listId, { loop, repos })
  return loop
}

/** Called by every screen after a write to a list: schedules a debounced sync (1.5 s). Nothing when the list is not synced here. */
export function notifyListChanged(listId: string): void {
  loops.get(listId)?.loop.poke()
}

/** Sync a list now (pull to refresh). Does nothing for a list that is not synced on this screen. */
export function syncListNow(listId: string): Promise<void> {
  return loops.get(listId)?.loop.syncNow() ?? Promise.resolve()
}

/** Sync state of a list for `ShareStatusLine` and for the list screen's re-read on `rev`. "local" for a list that is not shared. */
export function useShareSync(listId: string): ShareSyncState {
  const repos = useRepos()
  const loop = loopFor(repos, listId)
  useEffect(() => {
    void loop.load()
  }, [loop])
  return useSyncExternalStore(loop.subscribe, loop.getState, () => LOCAL_STATE)
}

/**
 * Owns the sync loop of a list while the component that calls it is mounted: runs once on mount, 1.5 s after a write,
 * every 15 s, and not while the app is in the background. `ShareStatusLine` is the one caller. Returns the state and a
 * pull-to-refresh function.
 */
export function useShareLoop(listId: string): { state: ShareSyncState; syncNow(): Promise<void> } {
  const repos = useRepos()
  const loop = loopFor(repos, listId)
  useEffect(() => {
    loop.start()
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? loop.resume() : loop.pause()))
    return () => {
      sub.remove()
      loop.stop()
    }
  }, [loop])
  const state = useSyncExternalStore(loop.subscribe, loop.getState, () => LOCAL_STATE)
  return { state, syncNow: () => loop.syncNow() }
}
