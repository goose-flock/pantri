// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The pantri-api share routes as the client sees them. `fetch` only; the fake server in tests implements the same interface. */
import type { Row } from '../data/db'
import type { Changes } from '../data/sync'

export const DEFAULT_API = 'https://pantri-api.gooseapps.eu'

export interface CreateRequest {
  deviceId: string
  rows: { list: Row[]; item: Row[] }
}
export interface CreateResponse {
  shareId: string
  code: string
  token: string
  rev: number
}
export interface JoinResponse {
  shareId: string
  listId: string
  token: string
  rev: number
  rows: Changes
  devices: number
}
export interface SyncRequest {
  since: number
  rows: Changes
}
export interface SyncResponse {
  rev: number
  rows: Changes
  devices: number
}

export interface ShareApi {
  create(req: CreateRequest): Promise<CreateResponse>
  join(req: { code: string; deviceId: string }): Promise<JoinResponse>
  sync(shareId: string, token: string, req: SyncRequest): Promise<SyncResponse>
  newCode(shareId: string, token: string): Promise<{ code: string }>
  leave(shareId: string, token: string): Promise<void>
}

/**
 * A failed call. `offline`: the request never got an answer (fetch threw). `http`: the server answered with a status and,
 * when it follows the jsonError shape, a code ("RATE_LIMITED", "SHARE_FULL", "LIST_FULL", "NOT_FOUND", "UNAUTHORIZED", "GONE").
 */
export class ShareError extends Error {
  constructor(
    readonly kind: 'offline' | 'http',
    readonly status: number,
    readonly code: string,
    message?: string,
    readonly retryAfterS: number | null = null,
  ) {
    super(message ?? `${kind} ${status} ${code}`)
    this.name = 'ShareError'
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean
  status: number
  headers: { get(name: string): string | null }
  text(): Promise<string>
}>

export function httpApi(baseUrl: string = DEFAULT_API, fetchFn: FetchLike = fetch as unknown as FetchLike): ShareApi {
  const base = baseUrl.replace(/\/+$/, '')
  async function call<T>(path: string, body: unknown, token?: string): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (token) headers.authorization = `Bearer ${token}`
    let res
    try {
      res = await fetchFn(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
    } catch {
      throw new ShareError('offline', 0, 'OFFLINE', 'No connection')
    }
    const raw = await res.text().catch(() => '')
    let json: unknown = null
    try {
      json = raw ? JSON.parse(raw) : null
    } catch {
      json = null
    }
    if (!res.ok) {
      const e = (json as { error?: { code?: unknown; message?: unknown } } | null)?.error
      const retry = Number(res.headers.get('Retry-After'))
      throw new ShareError('http', res.status, typeof e?.code === 'string' ? e.code : `HTTP_${res.status}`, typeof e?.message === 'string' ? e.message : undefined, Number.isFinite(retry) && retry > 0 ? retry : null)
    }
    return json as T
  }
  return {
    create: (req) => call('/v2/share', req),
    join: (req) => call('/v2/share/join', req),
    sync: (id, token, req) => call(`/v2/share/${encodeURIComponent(id)}/sync`, req, token),
    newCode: (id, token) => call(`/v2/share/${encodeURIComponent(id)}/code`, {}, token),
    leave: async (id, token) => {
      await call(`/v2/share/${encodeURIComponent(id)}/leave`, {}, token)
    },
  }
}
