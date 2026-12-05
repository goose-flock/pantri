// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The List's controller: loads `listView`, keeps the walk session, and holds every action of Slip and walk mode (tick,
 * untick, Not here, remove) with its Undo. The screens are thin and call this.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PixelRatio } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { tick as hapticTick } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import type { Item } from '../../data/types'
import { listView } from '../../service/kitchen'
import { notifyListChanged, useShareSync } from '../../share'
import { staplesCount } from '../staples/count'
import { isFirstAction, noteAction, trackForeground } from '../walk/foreground'
import {
  emptyWalk, hasWalk, isExpired, isWalking, jumpTo as jumpWalk, leaveWalk, onTick, onUntick, settleJump, walkView, type WalkState,
} from '../walk/session'
import { aisleBlocks, doneCount, itemCount, openCount, type AisleBlock, type ListViewData } from './blocks'
import { amountText, columnsFor, displayName } from './format'
import { onListsChanged } from './changed'
import { takeNotice } from './notice'

trackForeground()

/** What the bar above the add bar (or the slab) is saying. */
export interface Bar {
  kind: 'undo' | 'toast' | 'error'
  text: string
  /** changes with every new line so the 5 s start over */
  token: number
  run?: () => Promise<void>
}

export interface EmptyInfo {
  /** nothing used yet: no store, no trips */
  firstRun: boolean
  /** items the first staples set would add */
  staples: number
  /** offer "JOIN A SHARED LIST" (no list on this phone has been shared or joined) */
  offerJoin: boolean
}

export function useList(listId: string) {
  const repos = useRepos()
  const [view, setView] = useState<ListViewData | null>(null)
  const viewRef = useRef<ListViewData | null>(null)
  const [walk, setWalkState] = useState<WalkState>(() => emptyWalk(listId))
  const walkRef = useRef<WalkState>(walk)
  const [now, setNow] = useState(() => Date.now())
  const [bar, setBar] = useState<Bar | null>(null)
  const barToken = useRef(0)
  const [storeName, setStoreName] = useState<string | null>(null)
  const [empty, setEmpty] = useState<EmptyInfo>({ firstRun: false, staples: 0, offerJoin: false })
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const nameRef = useRef<string | null>(null)
  const [keepAwake, setKeepAwakePref] = useState(true)
  const [hints, setHints] = useState({ slip: true, walk: true })
  const fontScale = PixelRatio.getFontScale()

  const sync = useShareSync(listId)

  // ── the bar ───────────────────────────────────────────────────────────────

  const show = useCallback((kind: Bar['kind'], text: string, run?: () => Promise<void>) => {
    barToken.current += 1
    setBar({ kind, text, run, token: barToken.current })
  }, [])
  const clearBar = useCallback((token: number) => setBar((b) => (b && b.token === token ? null : b)), [])

  // ── loading ───────────────────────────────────────────────────────────────

  const refresh = useCallback(async (): Promise<ListViewData | null> => {
    const v = await listView(repos, listId)
    viewRef.current = v
    setView(v)
    setStoreName(v?.list.storeId ? ((await repos.stores.get(v.list.storeId))?.name ?? null) : null)
    if (v && itemCount(aisleBlocks(v)) === 0) {
      const trips = await repos.trips.forList(listId, 1)
      const lists = await repos.lists.all()
      const links = await repos.shareLinks.all()
      setEmpty({
        firstRun: !v.list.storeId && trips.length === 0,
        staples: await staplesCount(repos, listId),
        offerJoin: links.length === 0 && lists.every((l) => !l.shareId),
      })
    }
    return v
  }, [repos, listId])

  const commitWalk = useCallback(
    (next: WalkState) => {
      walkRef.current = next
      setWalkState(next)
      const nothing = !next.startedAt && !next.candidateTickAt
      void (nothing ? repos.local.remove(LOCAL.walk(listId)) : repos.local.set(LOCAL.walk(listId), next))
    },
    [repos, listId],
  )

  const loadLocal = useCallback(async () => {
    let w = await repos.local.get<WalkState | null>(LOCAL.walk(listId), null)
    if (!w || w.listId !== listId) w = emptyWalk(listId)
    if (isExpired(w, Date.now())) {
      w = emptyWalk(listId)
      await repos.local.remove(LOCAL.walk(listId))
    }
    walkRef.current = w
    setWalkState(w)
    const name = await repos.local.get<string | null>(LOCAL.deviceName, null)
    nameRef.current = name || null
    setDeviceName(name || null)
    setKeepAwakePref(await repos.local.get<boolean>(LOCAL.keepAwake, true))
    setHints({ slip: await repos.local.get<boolean>(LOCAL.hintSlip, false), walk: await repos.local.get<boolean>(LOCAL.hintWalk, false) })
  }, [repos, listId])

  // when the List gains focus: re-read everything, and show what another screen left for it
  useFocusEffect(
    useCallback(() => {
      let live = true
      void (async () => {
        await loadLocal()
        if (!live) return
        await refresh()
        const n = takeNotice()
        if (n && live) show(n.undo ? 'undo' : 'toast', n.text, n.undo)
      })()
      return () => {
        live = false
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadLocal, refresh]),
  )

  // another app's event changed the lists while this screen is up: re-read, and show what it left
  useEffect(
    () =>
      onListsChanged(() => {
        void (async () => {
          await refresh()
          const n = takeNotice()
          if (n) show(n.undo ? 'undo' : 'toast', n.text, n.undo)
        })()
      }),
    [refresh, show],
  )

  // a sync brought something in
  useEffect(() => {
    let live = true
    void (async () => {
      if (live && sync.rev) await refresh()
    })()
    return () => {
      live = false
    }
  }, [sync.rev, refresh])

  // every minute while shown: the clock, and the 30 minute expiry
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (isExpired(walkRef.current, n)) commitWalk(emptyWalk(listId))
    }, 30_000)
    return () => clearInterval(t)
  }, [commitWalk, listId])

  // the toast after another phone changed an item we edited
  useEffect(() => {
    const id = sync.overwrittenItems[0]
    if (!id) return
    const it = viewRef.current && aisleBlocks(viewRef.current).flatMap((b) => b.rows).find((r) => r.item.id === id)?.item
    if (!it) return
    const a = amountText(it.qty, it.unit)
    show('toast', `${displayName(it.name)} changed${a ? ` to ${a}` : ''} on another phone.`)
  }, [sync.overwrittenItems, show])

  // ── actions ───────────────────────────────────────────────────────────────

  const guard = useCallback(
    async (fn: () => Promise<void>) => {
      try {
        await fn()
      } catch {
        show('error', "Couldn't save that. Try again.")
      }
    },
    [show],
  )

  const afterWrite = useCallback(
    async (wasTicked: boolean) => {
      const v = await refresh()
      if (wasTicked && v) commitWalk(onUntick(walkRef.current, Date.now(), v.done.length))
      notifyListChanged(listId)
    },
    [refresh, commitWalk, listId],
  )

  /** Put an item back the way it was (the Undo of a tick, a Not here, an untick). */
  const restoreState = useCallback(
    async (prev: Item) => {
      if (prev.unavailable) await repos.items.setUnavailable(prev.id, true, nameRef.current ?? undefined)
      else if (prev.checked) await repos.items.setChecked(prev.id, true, nameRef.current ?? undefined)
      else await repos.items.setChecked(prev.id, false)
      await afterWrite(!prev.checked)
    },
    [repos, afterWrite],
  )

  /** Tap: tick; tap a ticked cell: untick; tap a Not here cell: tick it. */
  const tap = useCallback(
    (item: Item) =>
      guard(async () => {
        const by = nameRef.current ?? undefined
        const name = displayName(item.name)
        const first = isFirstAction()
        noteAction()
        const v0 = viewRef.current
        if (item.checked) {
          await repos.items.setChecked(item.id, false, by)
          await afterWrite(true)
          show('undo', `${name} unticked`, async () => {
            await repos.items.setChecked(item.id, true, by)
            await afterWrite(false)
          })
          return
        }
        const blocks0 = v0 ? aisleBlocks(v0) : []
        const done = await repos.items.setChecked(item.id, true, by)
        hapticTick()
        const at = done?.checkedAt ?? Date.now()
        const cand = walkRef.current.candidateTickAt
        const wasWalking = isWalking(walkRef.current)
        const next = onTick(walkRef.current, at, {
          storeSet: !!v0?.list.storeId,
          firstActionSinceForeground: first,
          candidateStillTicked: cand != null && !!v0?.done.some((i) => i.checkedAt === cand),
          // open items before this tick; a Not here item was not counted as open
          openBefore: openCount(blocks0) + (item.unavailable ? 1 : 0),
        })
        commitWalk(next)
        await afterWrite(false)
        // the list turns into the aisle view on its own: say so, and how to get the whole list back
        show('undo', !wasWalking && isWalking(next) ? `${name} ticked · now in shopping view` : `${name} ticked`, () => restoreState(item))
      }),
    [guard, repos, afterWrite, commitWalk, show, restoreState],
  )

  /** Swipe left: Not here; on a Not here row, back on the list. */
  const notHere = useCallback(
    (item: Item) =>
      guard(async () => {
        const by = nameRef.current ?? undefined
        const name = displayName(item.name)
        noteAction()
        const clearing = item.unavailable
        await repos.items.setUnavailable(item.id, !clearing, by)
        await afterWrite(item.checked)
        show('undo', clearing ? `${name} · back on the list` : `${name} · not here`, () => restoreState(item))
      }),
    [guard, repos, afterWrite, show, restoreState],
  )

  const remove = useCallback(
    (item: Item) =>
      guard(async () => {
        await repos.items.remove(item.id)
        await afterWrite(item.checked)
        show('undo', `${displayName(item.name)} removed`, async () => {
          await repos.items.restore(item.id)
          await afterWrite(false)
        })
      }),
    [guard, repos, afterWrite, show],
  )

  // ── walk session ──────────────────────────────────────────────────────────

  const leave = useCallback(() => commitWalk(leaveWalk(walkRef.current)), [commitWalk])
  const jump = useCallback((aisle: string) => commitWalk(jumpWalk(walkRef.current, aisle)), [commitWalk])
  const markHint = useCallback(
    (which: 'slip' | 'walk') => {
      setHints((h) => ({ ...h, [which]: true }))
      void repos.local.set(which === 'slip' ? LOCAL.hintSlip : LOCAL.hintWalk, true)
    },
    [repos],
  )

  // a jump to an aisle that has nothing open any more is forgotten
  useEffect(() => {
    if (view && walkRef.current.jumpTo) {
      const settled = settleJump(walkRef.current, view)
      if (settled !== walkRef.current) commitWalk(settled)
    }
  }, [view, commitWalk])

  // ── derived ───────────────────────────────────────────────────────────────

  const blocks: AisleBlock[] = useMemo(() => (view ? aisleBlocks(view) : []), [view])
  const wv = useMemo(() => (view ? walkView(view, walk) : null), [view, walk])
  const walking = isWalking(walk) && !!view
  return {
    repos,
    view,
    storeName,
    blocks,
    walkView: wv,
    walk,
    walking,
    hasWalk: hasWalk(walk),
    now,
    bar,
    clearBar,
    show,
    empty,
    deviceName,
    keepAwake,
    hints,
    markHint,
    columns: columnsFor(fontScale),
    fontScale,
    open: openCount(blocks),
    ticked: doneCount(blocks),
    total: itemCount(blocks),
    tap,
    notHere,
    remove,
    leave,
    jump,
    refresh,
    shared: sync.shared,
  }
}
export type ListController = ReturnType<typeof useList>
