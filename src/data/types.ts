// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Domain objects returned by the repositories (camelCase, booleans as booleans). */
import type { StockStatus } from '../domain/stockPlan'

export interface List {
  id: string
  name: string
  icon: string | null
  color: string | null
  storeId: string | null
  dueAt: number | null
  shareId: string | null
  position: number
  archived: boolean
  createdAt: number
  updatedAt: number
}

export interface Item {
  id: string
  listId: string
  name: string
  normalizedName: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
  priceCents: number | null
  checked: boolean
  unavailable: boolean
  checkedAt: number | null
  checkedBy: string | null
  sourceApp: string | null
  sourceRef: string | null
  sourceTitle: string | null
  /** Who added it: the phone's name (device.name), or null. Shown as "· ANA" on shared lists. */
  addedBy: string | null
  position: number
  createdAt: number
  updatedAt: number
}

export interface ItemDraft {
  name: string
  qty?: number | null
  unit?: string | null
  /** Omit to let the categoriser decide. */
  aisle?: string
  note?: string | null
  priceCents?: number | null
  sourceApp?: string | null
  sourceRef?: string | null
  sourceTitle?: string | null
  addedBy?: string | null
}

export interface Store {
  id: string
  name: string
  lat: number | null
  lng: number | null
  updatedAt: number
}

export interface Template {
  id: string
  name: string
  icon: string | null
  updatedAt: number
}

export interface TemplateItem {
  id: string
  templateId: string
  name: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
  position: number
}

export interface Stock {
  id: string
  name: string
  normalizedName: string
  status: StockStatus
  qty: number | null
  unit: string | null
  aisle: string
  bestBefore: string | null
  updatedAt: number
}

/** One ticked item as the trip log remembers it (JSON in trip.ticks). */
export interface TripTick {
  itemId: string
  /** canonicalKey of the name */
  key: string
  name: string
  aisle: string
  qty: number | null
  unit: string | null
  /** checked_at, epoch ms */
  at: number
}

/** A finished shop (local only, never synced). */
export interface Trip {
  id: string
  listId: string
  storeId: string | null
  startedAt: number
  finishedAt: number
  /** True when a walk session ran for this shop. */
  walk: boolean
  openAtStart: number
  ticks: TripTick[]
  /** The walk-order offer's outcome: 'saved' (order applied), 'kept' (declined), or null. */
  decision: 'saved' | 'kept' | null
}

/** The sync state of one shared list on this phone (local only). */
export interface ShareLink {
  listId: string
  shareId: string
  code: string
  token: string
  rev: number
  /** "<table>:<id>" -> hash of the last version of that row exchanged with the server. */
  known: Record<string, string>
  peers: number
  lastSyncAt: number | null
  state: 'ok' | 'gone' | 'unauthorized' | 'full'
}
