// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * An in-memory pantri-api share relay that stores the last row it received per id, hands out a
 * revision per request, checks rows and caps, and never merges. Implements the client's `ShareApi`.
 */
import type { Row } from '../../data/db'
import type { Changes } from '../../data/sync'
import { ShareError, type CreateRequest, type CreateResponse, type JoinResponse, type ShareApi, type SyncRequest, type SyncResponse } from '../api'

interface StoredRow {
  tbl: 'list' | 'item'
  id: string
  data: Row
  deleted: number
  rev: number
}
interface Share {
  id: string
  code: string
  listId: string
  rev: number
  devices: Map<string, string>
  rows: Map<string, StoredRow>
}

const http = (status: number, code: string) => new ShareError('http', status, code)

export class FakeServer implements ShareApi {
  shares = new Map<string, Share>()
  /** every request fails like a dead connection while true */
  offline = false
  /** the next request answers with this error, once */
  failNext: ShareError | null = null
  /** requests received, by kind */
  calls = { create: 0, join: 0, sync: 0, code: 0, leave: 0 }
  /** rows received by sync, in total */
  rowsReceived = 0
  private n = 0
  private codes = 0

  /** Distinct six-character codes from the real alphabet. */
  private code(): string {
    const A = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
    let k = ++this.codes
    let out = ''
    for (let i = 0; i < 6; i++) {
      out = A[k % 30] + out
      k = Math.floor(k / 30)
    }
    return out
  }

  private gate(): void {
    if (this.offline) throw new ShareError('offline', 0, 'OFFLINE')
    if (this.failNext) {
      const e = this.failNext
      this.failNext = null
      throw e
    }
  }

  private check(share: { listId: string }, tbl: 'list' | 'item', rows: Row[]): StoredRow[] {
    return rows.map((r) => {
      if (typeof r.id !== 'string' || r.id.length < 1 || r.id.length > 200) throw http(400, 'INVALID_ROW')
      if (typeof r.updated_at !== 'number' || !Number.isFinite(r.updated_at)) throw http(400, 'INVALID_ROW')
      for (const v of Object.values(r)) if (!(v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)))) throw http(400, 'INVALID_ROW')
      if (JSON.stringify(r).length > 4096) throw http(400, 'INVALID_ROW')
      if (tbl === 'list' && r.id !== share.listId) throw http(400, 'INVALID_ROW')
      if (tbl === 'item' && r.list_id !== share.listId) throw http(400, 'INVALID_ROW')
      return { tbl, id: r.id, data: { ...r }, deleted: r.deleted ? 1 : 0, rev: 0 }
    })
  }

  private liveItems(s: Share): number {
    return [...s.rows.values()].filter((r) => r.tbl === 'item' && !r.deleted).length
  }

  private auth(shareId: string, token: string): { share: Share; deviceId: string } {
    const share = this.shares.get(shareId)
    if (!share) throw http(410, 'GONE')
    for (const [d, t] of share.devices) if (t === token) return { share, deviceId: d }
    throw http(401, 'UNAUTHORIZED')
  }

  async create(req: CreateRequest): Promise<CreateResponse> {
    this.gate()
    this.calls.create++
    if (req.rows.list.length !== 1) throw http(400, 'INVALID_ROW')
    const listId = req.rows.list[0].id as string
    const share: Share = { id: `sh${++this.n}`, code: this.code(), listId, rev: 1, devices: new Map(), rows: new Map() }
    const rows = [...this.check(share, 'list', req.rows.list), ...this.check(share, 'item', req.rows.item)]
    if (rows.filter((r) => r.tbl === 'item' && !r.deleted).length > 300) throw http(413, 'LIST_FULL')
    for (const r of rows) share.rows.set(`${r.tbl}:${r.id}`, { ...r, rev: 1 })
    const token = `tok${++this.n}`
    share.devices.set(req.deviceId, token)
    this.shares.set(share.id, share)
    return { shareId: share.id, code: share.code, token, rev: share.rev }
  }

  async join(req: { code: string; deviceId: string }): Promise<JoinResponse> {
    this.gate()
    this.calls.join++
    const share = [...this.shares.values()].find((s) => s.code === req.code)
    if (!share) throw http(404, 'NOT_FOUND')
    if (!share.devices.has(req.deviceId) && share.devices.size >= 10) throw http(409, 'SHARE_FULL')
    const token = `tok${++this.n}`
    share.devices.set(req.deviceId, token)
    return { shareId: share.id, listId: share.listId, token, rev: share.rev, rows: this.rowsSince(share, 0, null), devices: share.devices.size }
  }

  private rowsSince(share: Share, since: number, except: number | null): Changes {
    const out: Changes = { list: [], item: [] }
    for (const r of share.rows.values()) if (r.rev > since && r.rev !== except) out[r.tbl]!.push({ ...r.data })
    return out
  }

  async sync(shareId: string, token: string, req: SyncRequest): Promise<SyncResponse> {
    this.gate()
    this.calls.sync++
    const { share } = this.auth(shareId, token)
    const rows = [...this.check(share, 'list', req.rows.list ?? []), ...this.check(share, 'item', req.rows.item ?? [])]
    this.rowsReceived += rows.length
    let wrote: number | null = null
    if (rows.length) {
      const next = new Map(share.rows)
      for (const r of rows) next.set(`${r.tbl}:${r.id}`, { ...r, rev: share.rev + 1 })
      const live = [...next.values()].filter((r) => r.tbl === 'item' && !r.deleted).length
      if (live > 300) throw http(413, 'LIST_FULL')
      share.rows = next
      share.rev += 1
      wrote = share.rev
    }
    return { rev: share.rev, rows: this.rowsSince(share, req.since, wrote), devices: share.devices.size }
  }

  async newCode(shareId: string, token: string): Promise<{ code: string }> {
    this.gate()
    this.calls.code++
    const { share } = this.auth(shareId, token)
    share.code = this.code()
    return { code: share.code }
  }

  async leave(shareId: string, token: string): Promise<void> {
    this.gate()
    this.calls.leave++
    const { share, deviceId } = this.auth(shareId, token)
    share.devices.delete(deviceId)
    if (!share.devices.size) this.shares.delete(share.id)
  }

  /** Test helper: drop a phone as the 30-day cron would. */
  evict(shareId: string, deviceId: string): void {
    this.shares.get(shareId)?.devices.delete(deviceId)
  }
  /** Test helper: the share vanishes (410 on the next sync of a phone that still has the id). */
  destroy(shareId: string): void {
    this.shares.delete(shareId)
  }
}
