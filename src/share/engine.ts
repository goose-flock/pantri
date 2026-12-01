// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The sync loop of one shared list. No React: ./index wires it to hooks and AppState.
 *
 * Cadence while a loop runs and the app is active: once on start, 1.5 s after a local write (`poke`), every 15 s, and on
 * demand (`syncNow`, pull to refresh). Requests are serialised per list. Offline: the next try waits with backoff up to 60 s.
 */
import type { Repos } from '../data/repo'
import type { ShareApi } from './api'
import { syncOnce, type SyncOutcome } from './client'
import type { ShareSyncState } from './types'

export const POKE_MS = 1500
export const TICK_MS = 15_000
export const MAX_BACKOFF_MS = 60_000

export const LOCAL_STATE: ShareSyncState = { shared: false, status: 'local', peers: 0, lastSyncAt: null, rev: 0, overwrittenItems: [] }

export interface Timers {
  set(fn: () => void, ms: number): unknown
  clear(handle: unknown): void
}
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) }

export class ShareLoop {
  private state: ShareSyncState = LOCAL_STATE
  private listeners = new Set<() => void>()
  private timer: unknown = null
  private running: Promise<void> | null = null
  private again = false
  private failures = 0
  private active = false
  private starts = 0

  constructor(
    private readonly repos: Repos,
    private readonly api: ShareApi,
    readonly listId: string,
    private readonly timers: Timers = realTimers,
  ) {}

  getState = (): ShareSyncState => this.state
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private set(next: ShareSyncState): void {
    this.state = next
    for (const l of [...this.listeners]) l()
  }

  /** Reads the link into the state without syncing (what a screen that only watches `rev` needs). */
  async load(): Promise<void> {
    const link = await this.repos.shareLinks.get(this.listId)
    if (!link) return this.set(LOCAL_STATE)
    const status = link.state === 'ok' ? 'idle' : link.state
    this.set({ ...this.state, shared: true, status: this.state.status === 'local' ? status : this.state.status, peers: link.peers, lastSyncAt: link.lastSyncAt, rev: link.rev })
  }

  /** Starts the loop (idempotent per caller: every `start` needs its `stop`). */
  start(): void {
    this.starts++
    if (this.active) return
    this.active = true
    void this.run()
  }

  stop(): void {
    this.starts = Math.max(0, this.starts - 1)
    if (this.starts > 0) return
    this.active = false
    this.cancelTimer()
  }

  /** Call after the app comes back to the front; a background app does not poll. */
  pause(): void {
    this.cancelTimer()
  }
  resume(): void {
    if (this.active) void this.run()
  }

  /** A local write: sync soon, once, however many writes follow. */
  poke(): void {
    if (!this.active) return
    this.cancelTimer()
    this.timer = this.timers.set(() => void this.run(), POKE_MS)
  }

  /** Pull to refresh. */
  syncNow(): Promise<void> {
    return this.run()
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.timers.clear(this.timer)
    this.timer = null
  }

  private run(): Promise<void> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.cancelTimer()
    this.running = (async () => {
      do {
        this.again = false
        await this.once()
      } while (this.again && this.active)
    })().finally(() => {
      this.running = null
      const dead = this.state.status === 'gone' || this.state.status === 'unauthorized' || this.state.status === 'local'
      if (this.active && !dead) {
        const wait = this.failures > 0 ? Math.min(MAX_BACKOFF_MS, TICK_MS * 2 ** (this.failures - 1)) : TICK_MS
        this.timer = this.timers.set(() => void this.run(), wait)
      }
    })
    return this.running
  }

  private async once(): Promise<void> {
    const link = await this.repos.shareLinks.get(this.listId)
    if (!link) return this.set(LOCAL_STATE)
    this.set({ ...this.state, shared: true, status: 'syncing', peers: link.peers })
    let res: SyncOutcome
    try {
      res = await syncOnce(this.repos, this.api, this.listId)
    } catch {
      this.failures++
      return this.set({ ...this.state, status: 'error' })
    }
    this.failures = res.status === 'offline' || res.status === 'error' ? this.failures + 1 : 0
    this.set({
      shared: res.status !== 'local',
      status: res.status,
      peers: res.peers,
      lastSyncAt: res.lastSyncAt,
      rev: res.rev,
      overwrittenItems: res.overwrittenItems,
    })
  }
}
