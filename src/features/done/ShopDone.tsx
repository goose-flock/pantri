// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Shop done: what the shop came to, and the walk-order offer when this walk
 * says the store is laid out differently. The order only changes through the slab.
 */
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Body, Figure, Label, Screen, Slab } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import type { Trip } from '../../data/types'
import { labelFor } from '../../domain/export'
import { undoFinish } from '../../service/trip'
import { refreshReminders } from '../pantry/reminders'
import { Header, Hairline, ErrorLine, Note, TextAction } from '../settings/parts'
import { walkOrderProposal, type WalkOrderProposal } from './proposal'
import { finishedLine, footnote, notHereSentence, walkMinutes, walkSentence } from './summary'

interface Loaded {
  trip: Trip
  storeName: string | null
  listName: string
  proposal: WalkOrderProposal | null
  labels: Record<string, string>
  notHere: string[]
  /** Not here items came off the list (the shopper chose REMOVE at Finish) */
  removed: boolean
}

function toList(): void {
  // Back to the List, whatever was opened on top of it.
  router.dismissTo('/')
}

export function ShopDone() {
  const repos = useRepos()
  const { listId, trip: tripId } = useLocalSearchParams<{ listId: string; trip?: string }>()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [undo, setUndo] = useState(true)

  useEffect(() => {
    let live = true
    ;(async () => {
      const trip = tripId ? await repos.trips.get(tripId) : null
      if (!trip) return live && toList()
      const store = trip.storeId ? await repos.stores.get(trip.storeId) : null
      const list = await repos.lists.get(listId)
      const kept = (await repos.items.forList(listId)).filter((i) => i.unavailable).map((i) => i.name)
      // Not here items that came off the list were removed in the same finish: deleted, still Not here, stamped at or after it.
      const gone = await repos.db.all<{ name: string }>(
        'SELECT name FROM item WHERE list_id=? AND deleted=1 AND unavailable=1 AND updated_at>=? ORDER BY name',
        [listId, trip.finishedAt - 1000],
      )
      const proposal = await walkOrderProposal(repos, trip.id)
      const labels = trip.storeId ? await repos.stores.labels(trip.storeId) : {}
      if (live) setData({ trip, storeName: store?.name ?? null, listName: list?.name ?? 'Shopping list', proposal, labels, notHere: kept.length ? kept : gone.map((g) => g.name), removed: kept.length === 0 && gone.length > 0 })
    })().catch(() => live && setError("Couldn't load this shop."))
    return () => {
      live = false
    }
  }, [repos, listId, tripId])

  const answer = useCallback(
    async (save: boolean) => {
      if (!data?.proposal) return toList()
      try {
        if (save) {
          await repos.stores.setAisleOrder(data.proposal.storeId, data.proposal.order)
          await repos.trips.setDecision(data.trip.id, 'saved')
        } else await repos.trips.setDecision(data.trip.id, 'kept')
        toList()
      } catch {
        setError("Couldn't save that. Try again.")
      }
    },
    [data, repos],
  )

  const doUndo = useCallback(async () => {
    if (!data) return
    try {
      await undoFinish(repos, data.trip.id)
      void refreshReminders(repos)
      toList()
    } catch {
      setUndo(false)
      setError("Couldn't undo the finish.")
    }
  }, [data, repos])

  if (!data) {
    return (
      <Screen mode="theme">
        <Header title="Shop done" />
        {error ? <ErrorLine style={{ marginTop: 16 }}>{error}</ErrorLine> : null}
      </Screen>
    )
  }

  const { trip, proposal } = data
  const minutes = walkMinutes(trip)
  const sentence = notHereSentence(data.notHere, data.removed)
  const name = (a: string) => labelFor(a, data.labels)
  const line = (aisles: string[]) => aisles.map(name).join(' → ')
  const storeLabel = data.storeName ?? data.listName
  const undoProps = undo
    ? { label: finishedLine(trip.ticks.length), onUndo: () => void doUndo(), onExpire: () => setUndo(false), token: trip.id }
    : undefined

  return (
    <Screen
      mode="theme"
      scroll
      footer={
        proposal ? (
          <Slab label={proposal.storeName} figure={{ value: 'Save this order' }} onPress={() => void answer(true)} undo={undoProps} />
        ) : (
          <Slab label={storeLabel} figure={{ value: 'Back to the list' }} variant="ghost" onPress={toList} undo={undoProps} />
        )
      }
    >
      <Header title={`Shop done · ${storeLabel}`} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 40, rowGap: 8, marginTop: 24 }}>
        <Figure value={String(trip.ticks.length)} unit="items" size="current" fit />
        {minutes !== null ? <Figure value={String(minutes)} unit="min" size="current" fit /> : null}
      </View>

      {sentence ? <Body tone="ink2" style={{ marginTop: 16 }}>{sentence}</Body> : null}

      {proposal ? (
        <>
          <Hairline ink style={{ marginTop: 28 }} />
          <Label tone="accent" style={{ marginTop: 24 }}>Your walk</Label>
          <Body style={{ marginTop: 16 }}>{walkSentence(proposal.storeName, proposal.sentence.first, proposal.sentence.before)}</Body>
          <View style={{ marginTop: 24, gap: 14 }}>
            <DiffRow tag="Was" skip={proposal.span.skip} text={line(proposal.span.was)} dim />
            <DiffRow tag="Now" skip={proposal.span.skip} text={line(proposal.span.now)} />
          </View>
          <Note tone="ink3" style={{ marginTop: 20 }}>{footnote(proposal.walksUsed)}</Note>
          <Hairline style={{ marginTop: 20 }} />
          <TextAction label="Keep my old order" onPress={() => void answer(false)} style={{ marginTop: 8 }} />
        </>
      ) : null}

      {error ? <ErrorLine style={{ marginTop: 16 }}>{error}</ErrorLine> : null}
    </Screen>
  )
}

/** `WAS  +4  Pantry → Frozen → Household`: the tag, the unchanged aisles before the span, then the span. */
function DiffRow({ tag, skip, text, dim }: { tag: string; skip: number; text: string; dim?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }} accessible accessibilityLabel={`${tag}: ${skip > 0 ? `${skip} unchanged aisles, then ` : ''}${text}`}>
      <Label tone={dim ? 'ink3' : 'ink'} style={{ width: 40 }}>{tag}</Label>
      {skip > 0 ? <Label tone="ink3">{`+${skip}`}</Label> : null}
      <Body tone={dim ? 'ink3' : 'ink'} style={{ flex: 1, fontSize: 19 }}>{text}</Body>
    </View>
  )
}
