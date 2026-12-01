// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Handoff receiver: turns an event from another app (Recpy first) into a
 * normalised, validated RecipeListEvent. Pure; never throws.
 *
 * Shape status: `recpy.shopping_list` below is defined here (see
 * docs/handoff.md); there is no shared event document yet. The three
 * Pantri 1 shapes (recpy.add_to_pantri, pantri.add_items, nibbl.restock_pantri)
 * are accepted as legacy input so existing deep links keep working.
 */
import { parseUnit } from './units'
import type { Ingredient } from './stockPlan'

export const MAX_HANDOFF_ITEMS = 200
export const MAX_FRAGMENT_LENGTH = 20_000

export type HandoffSource = 'recpy' | 'goosie' | 'nibbl' | 'unknown'

export interface RecipeRef {
  id?: string
  title: string
  url?: string
  servings?: number
  originalServings?: number
}

export interface RecipeListEvent {
  v: 1
  /** Idempotency key: applying the same id twice changes nothing. */
  id: string
  type: 'recpy.shopping_list'
  source: HandoffSource
  issuedAt: number
  /** Target list; null = the receiver picks (default list, or a new one named after the recipe). */
  listId: string | null
  recipe?: RecipeRef
  /** Amounts are for `recipe.servings` (already scaled by the sender). */
  items: Ingredient[]
  /** Subtract pantry stock before adding (default true). */
  subtractStock: boolean
}

export type HandoffResult = { ok: true; event: RecipeListEvent } | { ok: false; error: string }

const fail = (error: string): HandoffResult => ({ ok: false, error })
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined

function cleanItem(raw: unknown): Ingredient | string {
  if (!isObj(raw)) return 'item is not an object'
  const name = str(raw.name, 200)
  if (!name) return 'item without a usable name'
  let qty: number | null = null
  if (raw.qty != null) {
    if (typeof raw.qty !== 'number' || !Number.isFinite(raw.qty) || raw.qty <= 0 || raw.qty >= 1_000_000) return `bad qty for ${name}`
    qty = Math.round(raw.qty * 1000) / 1000
  }
  let unit: string | null = null
  let note = str(raw.note, 300) ?? null
  if (typeof raw.unit === 'string' && raw.unit.trim()) {
    const u = parseUnit(raw.unit.trim())
    if (typeof u === 'string') unit = u
    else if (u === undefined) {
      // Unknown unit: keep amount and unit as text and drop the numeric amount, so it can never sum with a plain count.
      const text = qty != null ? `${qty} ${raw.unit.trim()}` : raw.unit.trim()
      note = note ? `${text}; ${note}` : text
      qty = null
    }
  }
  const out: Ingredient = { name, qty, unit, note }
  if (raw.optional === true) out.optional = true
  return out
}

function cleanItems(v: unknown): Ingredient[] | string {
  if (!Array.isArray(v) || v.length === 0) return 'items must be a non-empty array'
  if (v.length > MAX_HANDOFF_ITEMS) return `more than ${MAX_HANDOFF_ITEMS} items`
  const out: Ingredient[] = []
  for (const r of v) {
    const c = cleanItem(r)
    if (typeof c === 'string') return c
    out.push(c)
  }
  return out
}

const posNum = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)

function cleanRecipe(v: unknown): RecipeRef | undefined {
  if (!isObj(v)) return undefined
  const title = str(v.title ?? v.recipeTitle, 200)
  if (!title) return undefined
  const r: RecipeRef = { title }
  const id = str(v.id ?? v.recipeId, 100)
  if (id) r.id = id
  const url = str(v.url ?? v.recipeUrl, 500)
  if (url && /^https?:\/\//i.test(url)) r.url = url // never keep javascript: or data: links
  const servings = posNum(v.servings)
  if (servings) r.servings = servings
  const orig = posNum(v.originalServings)
  if (orig) r.originalServings = orig
  return r
}

/** Validate any supported event shape. */
export function parseHandoff(input: unknown): HandoffResult {
  if (!isObj(input)) return fail('event is not an object')
  if (input.v !== 1) return fail('unsupported version')
  const id = str(input.id, 100)
  if (!id) return fail('missing event id')
  if (typeof input.issuedAt !== 'number' || !Number.isFinite(input.issuedAt)) return fail('missing issuedAt')
  const source: HandoffSource =
    input.source === 'recpy' || input.source === 'goosie' || input.source === 'nibbl' ? input.source : 'unknown'

  const type = input.type
  if (type === 'recpy.shopping_list') {
    const items = cleanItems(input.items)
    if (typeof items === 'string') return fail(items)
    const listId = input.listId == null ? null : str(input.listId, 100)
    if (listId === undefined) return fail('bad listId')
    const recipe = cleanRecipe(input.recipe)
    return {
      ok: true,
      event: { v: 1, id, type, source, issuedAt: input.issuedAt, listId, recipe, items, subtractStock: input.subtractStock !== false },
    }
  }

  // Legacy Pantri 1 shapes: { payload: {...} }
  const payload = input.payload
  if (!isObj(payload)) return fail('missing payload')
  if (type === 'recpy.add_to_pantri') {
    const items = cleanItems(payload.items)
    if (typeof items === 'string') return fail(items)
    const recipe = cleanRecipe(payload)
    if (!recipe) return fail('missing recipeTitle')
    return { ok: true, event: { v: 1, id, type: 'recpy.shopping_list', source, issuedAt: input.issuedAt, listId: null, recipe, items, subtractStock: true } }
  }
  if (type === 'pantri.add_items') {
    const items = cleanItems(payload.items)
    if (typeof items === 'string') return fail(items)
    const listId = payload.listId == null ? null : str(payload.listId, 100)
    if (listId === undefined) return fail('bad listId')
    const prov = isObj(payload.provenance) ? str(payload.provenance.recipeTitle, 200) : undefined
    return { ok: true, event: { v: 1, id, type: 'recpy.shopping_list', source, issuedAt: input.issuedAt, listId, recipe: prov ? { title: prov } : undefined, items, subtractStock: false } }
  }
  if (type === 'nibbl.restock_pantri') {
    const items = cleanItems(payload.suggestedItems)
    if (typeof items === 'string') return fail(items)
    return { ok: true, event: { v: 1, id, type: 'recpy.shopping_list', source, issuedAt: input.issuedAt, listId: null, items, subtractStock: false } }
  }
  return fail('unknown event type')
}

/** Decode "#p=<base64url JSON>" (or "p=..." / the bare value) from a deep link. */
export function decodeHandoffFragment(fragment: string): HandoffResult {
  if (!fragment) return fail('empty fragment')
  const value = fragment.startsWith('#') ? fragment.slice(1) : fragment
  const param = value.includes('=') ? new URLSearchParams(value).get('p') : value
  if (!param) return fail('no payload parameter')
  if (param.length > MAX_FRAGMENT_LENGTH) return fail('payload too large')
  try {
    const b64 = param.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return parseHandoff(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return fail('payload is not valid base64 JSON')
  }
}

/** Encode an event for a deep link (tests and Recpy's sender use the same function). */
export function encodeHandoffFragment(event: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(event))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return 'p=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
