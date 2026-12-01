// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * What flock-link stored for Pantri: sender check, the one-time "accept this build" hold (both in the kit's
 * createFlockInbox), then `pantri.add_items` applied to the list. Pure of React Native, so vitest runs it on the in-memory
 * database.
 *
 * Final outcomes (applied, duplicate, invalid, another event type, a newer contract) return normally and the entry is
 * acked. A thrown error (a database failure) propagates, so the entry stays for the next drain.
 */
import { ACTION_PANTRI_ADD_ITEMS, validateActionApply } from '@goose/flock-events'
import { createFlockInbox, type FlockInbox } from '@goose/flock-link/inbox'
import { resolveCurrentList } from '../data/current'
import { LOCAL } from '../data/keys'
import type { Repos } from '../data/repo'
import { applyAddItems, logIgnoredHandoff, type HandoffOutcome } from '../service/kitchen'
import { KNOWN_CERTS } from './trust'

export type ApplyResult =
  | { kind: 'applied'; outcome: HandoffOutcome; from: string }
  | { kind: 'ignored'; reason: string }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** One event that passed the sender check: apply it, or note why not. */
export async function handleEvent(repos: Repos, ev: unknown): Promise<ApplyResult> {
  const id = isObj(ev) && typeof ev.id === 'string' && ev.id.length > 0 && ev.id.length <= 100 ? ev.id : null
  const type = isObj(ev) && typeof ev.type === 'string' ? ev.type : 'unknown'
  const ignore = async (reason: string): Promise<ApplyResult> => {
    if (id) await logIgnoredHandoff(repos, id, type, reason)
    return { kind: 'ignored', reason }
  }
  // Another event type (an old recpy.shopping_list, anything else): not Pantri's to apply.
  if (!isObj(ev) || ev.type !== 'flock.action.apply') return ignore('other')
  const check = validateActionApply(ev, ACTION_PANTRI_ADD_ITEMS)
  if (!check.ok) return ignore(`${check.reason}: ${check.errors[0] ?? ''}`.trim())
  const current = await resolveCurrentList(repos)
  const outcome = await applyAddItems(repos, check.event as Parameters<typeof applyAddItems>[1], { currentListId: current.id })
  return { kind: 'applied', outcome, from: check.event.askedBy.app }
}

/** The inbox for Pantri's local key/value store; `handle` also gets what each applied event did. */
export function createPantriInbox(repos: Repos): FlockInbox<ApplyResult> {
  return createFlockInbox<ApplyResult>({
    kv: repos.local,
    known: KNOWN_CERTS,
    keys: { accepted: LOCAL.flockAccepted, pending: LOCAL.flockPending },
    handle: (ev) => handleEvent(repos, ev),
  })
}
