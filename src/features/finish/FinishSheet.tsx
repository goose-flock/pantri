// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Body, Figure, Label, Sheet, Slab, ThemeProvider } from '@goose/ui-native'
import { CapsSegmented, LabelButton } from '../list/ui'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import { finishShop, undoFinish } from '../../service/trip'
import { listView } from '../../service/kitchen'
import { notifyListChanged } from '../../share'
import { refreshReminders } from '../pantry/reminders'
import { walkOrderProposal } from '../done/proposal'
import { setNotice } from '../list/notice'
import { hasWalk, isExpired, type WalkState } from '../walk/session'
import { useWalkTheme } from '../walk/useWalkMode'

/**
 * The Finish sheet: what is bought, what stays, what to do with Not here items, and one slab. Finishing
 * writes the trip, clears the ticked items and ends the walk; with a walk order to offer it goes on to Shop done,
 * otherwise back to the List with an Undo.
 */
export function FinishSheet({ listId }: { listId: string }) {
  const mode = useWalkTheme(listId)
  return (
    <ThemeProvider mode={mode}>
      <Inner listId={listId} />
    </ThemeProvider>
  )
}

function Inner({ listId }: { listId: string }) {
  const insets = useSafeAreaInsets()
  const repos = useRepos()
  const router = useRouter()
  const [counts, setCounts] = useState<{ bought: number; still: number; notHere: number } | null>(null)
  const [mode, setMode] = useState<'keep' | 'remove'>('keep')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void listView(repos, listId).then((v) => {
      if (!live || !v) return
      setCounts({ bought: v.done.length, still: v.open.reduce((n, g) => n + g.items.length, 0), notHere: v.unavailable.length })
    })
    return () => {
      live = false
    }
  }, [repos, listId])

  const close = () => router.back()

  const finish = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      // a walk that ran out (30 minutes without a tick) is no longer a walk
      const stored = await repos.local.get<WalkState | null>(LOCAL.walk(listId), null)
      const walk = stored && stored.listId === listId && hasWalk(stored) && !isExpired(stored, Date.now()) ? stored : null
      const name = (await repos.local.get<string | null>(LOCAL.deviceName, null)) || null
      const r = await finishShop(repos, listId, { unavailable: mode, walk, deviceName: name })
      notifyListChanged(listId)
      void refreshReminders(repos)
      const proposal = await walkOrderProposal(repos, r.tripId)
      if (proposal) {
        router.replace(`/done/${listId}?trip=${r.tripId}`)
        return
      }
      setNotice({
        text: r.stocked > 0 ? `Shop finished · ${r.stocked} in your pantry` : `Shop finished · ${r.cleared} cleared`,
        undo: async () => {
          await undoFinish(repos, r.tripId)
          void refreshReminders(repos)
          notifyListChanged(listId)
        },
      })
      close()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <Sheet visible onClose={close} scroll={false}>
      {counts ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8 }}>
            <Label tone="ink3">Finish this shop?</Label>
            <LabelButton label="Close" tone="ink" onPress={close} />
          </View>
          <Figure value={String(counts.bought)} unit="Bought" size="row" />
          <Label tone="ink2" style={{ marginTop: 12 }}>{`${counts.still} still on the list`}</Label>
          {counts.bought > 0 ? <Body size="secondary" tone="ink3" style={{ marginTop: 6 }}>{`Finishing clears the ${counts.bought} bought and puts them in your pantry. You can undo it right after.`}</Body> : null}
          {counts.notHere > 0 ? (
            <View style={{ marginTop: 20 }}>
              <Label tone="ink2" style={{ marginBottom: 10 }}>{`Not here · ${counts.notHere}`}</Label>
              <CapsSegmented
                accessibilityLabel="What to do with the items that were not here"
                options={[
                  { value: 'keep', label: 'Keep on the list' },
                  { value: 'remove', label: 'Remove' },
                ]}
                value={mode}
                onChange={setMode}
              />
            </View>
          ) : null}
          {failed ? <Body size="secondary" tone="warn" style={{ marginTop: 14 }}>{"Couldn't save that. Try again."}</Body> : null}
          {counts.bought > 0 ? (
            <View style={{ marginTop: 22, marginHorizontal: -20, marginBottom: -(Math.max(insets.bottom, 16) + 8) }}>
              <Slab label="Finish shop" figure={{ value: `${counts.bought} bought` }} onPress={() => void finish()} />
            </View>
          ) : (
            <Body tone="ink2" style={{ marginTop: 16 }}>Tick what is in the cart first, then finish the shop.</Body>
          )}
        </>
      ) : null}
    </Sheet>
  )
}
