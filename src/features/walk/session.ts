// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The walk session: when a shop becomes a walk, when it ends, and what walk mode shows. Pure
 * functions over a `WalkState` stored in local kv `walk.<listId>` (LOCAL.walk).
 *
 * Before a walk starts, `candidateTickAt` and `openAtStart` hold the lone first tick (and the open count it was made
 * against), so a walk begun by a second tick still records the first tick's time and open count.
 */
import type { AisleBlock, BlockRow, BlockSource } from '../list/blocks'
import { aisleBlocks } from '../list/blocks'

export interface WalkState {
  listId: string
  /** walk mode shown (false while "left" through Back) */
  active: boolean
  /** set when the walk starts */
  startedAt: number | null
  lastTickAt: number | null
  /** a lone tick that did not start a walk */
  candidateTickAt: number | null
  openAtStart: number
  jumpTo: string | null
}

export const WALK_SECOND_TICK_MS = 3 * 60_000
export const WALK_IDLE_MS = 30 * 60_000

export const emptyWalk = (listId: string): WalkState => ({
  listId,
  active: false,
  startedAt: null,
  lastTickAt: null,
  candidateTickAt: null,
  openAtStart: 0,
  jumpTo: null,
})

export interface StartContext {
  now: number
  /** the list has a store */
  storeSet: boolean
  /** this tick is the first action (tick, Not here, add, edit) since Pantri came to the front */
  firstActionSinceForeground: boolean
  /** the candidate tick's item is still ticked */
  candidateStillTicked: boolean
}

/** A walk that was started (it may be hidden because the shopper went back to the whole list). */
export const hasWalk = (s: WalkState | null): s is WalkState & { startedAt: number } => !!s && s.startedAt != null

/** Walk mode is on screen. */
export const isWalking = (s: WalkState | null): boolean => hasWalk(s) && s.active

/** 30 minutes without a tick: the walk is over (nothing is finished on its own). */
export function isExpired(s: WalkState, now: number): boolean {
  return hasWalk(s) && s.lastTickAt != null && now - s.lastTickAt > WALK_IDLE_MS
}

/**
 * Does a tick (not an untick, not Not here) start a walk? Yes when a walk is already running (also one the shopper left
 * with Back: the next tick returns to it at once), when the list has a store and this is the first action since Pantri
 * came to the front, or when another tick on this list less than 3 minutes ago is still ticked.
 */
export function shouldStartWalk(s: WalkState, c: StartContext): boolean {
  if (hasWalk(s) && !isExpired(s, c.now)) return true
  if (c.storeSet && c.firstActionSinceForeground) return true
  return s.candidateTickAt != null && c.candidateStillTicked && c.now - s.candidateTickAt < WALK_SECOND_TICK_MS
}

export interface TickContext extends StartContext {
  /** open items on the list before this tick (the ticked item included) */
  openBefore: number
}

/** The session after a tick. */
export function onTick(state: WalkState, now: number, c: Omit<TickContext, 'now'>): WalkState {
  // an expired walk is forgotten: this tick starts from scratch
  const s = isExpired(state, now) ? emptyWalk(state.listId) : state
  const ctx: TickContext = { ...c, now }
  if (shouldStartWalk(s, ctx)) {
    if (hasWalk(s)) return { ...s, active: true, lastTickAt: now }
    const viaCandidate = s.candidateTickAt != null && c.candidateStillTicked && now - s.candidateTickAt < WALK_SECOND_TICK_MS
    return {
      ...s,
      active: true,
      startedAt: viaCandidate ? s.candidateTickAt : now,
      // the candidate remembered how many were open when it was made; a first-tick start reads it now
      openAtStart: viaCandidate ? s.openAtStart : c.openBefore,
      lastTickAt: now,
      candidateTickAt: null,
    }
  }
  return { ...s, candidateTickAt: now, openAtStart: c.openBefore, lastTickAt: now }
}

/** The session after an untick or an Undo of a tick. `ticksLeft` = ticked items on the list now. With none left the walk ends. */
export function onUntick(s: WalkState, _now: number, ticksLeft: number): WalkState {
  if (ticksLeft > 0) return s
  return emptyWalk(s.listId)
}

/** Back, or the clock in the header: show the whole list. The session stays; the next tick returns to the walk. */
export const leaveWalk = (s: WalkState): WalkState => (hasWalk(s) ? { ...s, active: false } : s)

/** Make an aisle the current one. */
export const jumpTo = (s: WalkState, aisle: string): WalkState => ({ ...s, jumpTo: aisle })

/** Whole minutes since the walk started. */
export const walkMinutes = (s: WalkState, now: number): number => (hasWalk(s) ? Math.max(0, Math.floor((now - s.startedAt) / 60_000)) : 0)

// ── What walk mode shows ────────────────────────────────────────────────────

/** A later aisle as one line: its place, its open count and the open items' names. */
export interface AisleLine {
  aisle: string
  label: string
  position: number
  open: number
  names: string[]
}

export interface WalkView {
  /** every ticked item, for the DONE row */
  done: BlockRow[]
  /** Not here rows of aisles with nothing open left: they stay reachable (a tap ticks one after all), as a line beside Done */
  missing: BlockRow[]
  /** the aisle in the hero: its open and Not here rows (ticked rows are in `done`) */
  current: AisleBlock | null
  /** the next aisle with open items after the current one, shown in full */
  next: AisleBlock | null
  /** every other aisle with open items, in store order, one line each */
  later: AisleLine[]
  /** aisle -> 1-based position among the aisles that have items */
  index: Record<string, number>
  /** how many aisles have items */
  total: number
  /** the slab is primary: nothing is open outside the current aisle */
  finishPrimary: boolean
}

/**
 * The current aisle is the first aisle in store order with open items, unless `jumpTo` is set and still has open items.
 * Ticked rows leave the aisles (they are in `done`); Not here rows stay in place.
 */
export function walkView(view: BlockSource, s: Pick<WalkState, 'jumpTo'>): WalkView {
  const blocks = aisleBlocks(view)
  const index: Record<string, number> = {}
  for (const b of blocks) index[b.aisle] = b.position
  const done = blocks.flatMap((b) => b.rows.filter((r) => r.state === 'done'))
  const live = blocks.filter((b) => b.open > 0)
  const missing = blocks.filter((b) => b.open === 0).flatMap((b) => b.rows.filter((r) => r.state === 'missing'))
  const withoutDone = (b: AisleBlock): AisleBlock => ({ ...b, rows: b.rows.filter((r) => r.state !== 'done') })

  const jumped = s.jumpTo ? live.find((b) => b.aisle === s.jumpTo) : undefined
  const cur = jumped ?? live[0] ?? null
  const after = cur ? live.find((b) => b.position > cur.position) : undefined
  const later: AisleLine[] = live
    .filter((b) => b !== cur && b !== after)
    .map((b) => ({
      aisle: b.aisle,
      label: b.label,
      position: b.position,
      open: b.open,
      names: b.rows.filter((r) => r.state === 'open').map((r) => r.item.name),
    }))
  return {
    done,
    missing,
    current: cur ? withoutDone(cur) : null,
    next: after ? withoutDone(after) : null,
    later,
    index,
    total: blocks.length,
    finishPrimary: !after && later.length === 0,
  }
}

/** `jumpTo` that points at an aisle with nothing open left is cleared (the hero is the first open aisle again). */
export function settleJump(s: WalkState, view: BlockSource): WalkState {
  if (!s.jumpTo) return s
  const has = aisleBlocks(view).some((b) => b.aisle === s.jumpTo && b.open > 0)
  return has ? s : { ...s, jumpTo: null }
}
