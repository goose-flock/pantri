// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Sheet, ThemeProvider, useTheme } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import type { Item } from '../../data/types'
import { notifyListChanged } from '../../share'
import { amountText, aisleLabel, displayName } from '../list/format'
import { setNotice } from '../list/notice'
import { CapsPill, Hair } from '../list/ui'
import { noteAction } from '../walk/foreground'
import { useWalkTheme } from '../walk/useWalkMode'

/**
 * The item sheet: titled with the item, opens on the most common fix, the aisle. Two taps fix an aisle: hold,
 * pill. Edit opens its own screen; Remove is a button. In walk mode it is dark, like the screen under it.
 */
export function ItemSheet({ id }: { id: string }) {
  const repos = useRepos()
  const [item, setItem] = useState<Item | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void repos.items.get(id).then((i) => live && setItem(i))
    return () => {
      live = false
    }
  }, [repos, id])
  const mode = useWalkTheme(item?.listId ?? null)
  const router = useRouter()
  // the item is gone (removed on another phone): nothing to edit
  useEffect(() => {
    if (item === null) router.back()
  }, [item, router])
  if (!item) return null
  return (
    <ThemeProvider mode={mode}>
      <Inner first={item} />
    </ThemeProvider>
  )
}

function Inner({ first }: { first: Item }) {
  const repos = useRepos()
  const router = useRouter()
  const { accentText } = useTheme()
  const [item, setItem] = useState(first)
  const [order, setOrder] = useState<string[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    void (async () => {
      const list = await repos.lists.get(first.listId)
      const o = await repos.stores.aisleOrder(list?.storeId ?? null)
      const l = list?.storeId ? await repos.stores.labels(list.storeId) : {}
      if (live) {
        setOrder(o)
        setLabels(l)
      }
    })()
    return () => {
      live = false
    }
  }, [repos, first.listId])

  const close = useCallback(() => router.back(), [router])
  const run = async (fn: () => Promise<void>) => {
    try {
      setFailed(false)
      await fn()
    } catch {
      setFailed(true)
    }
  }

  const pickAisle = (aisle: string) =>
    run(async () => {
      const it = await repos.items.setAisle(item.id, aisle, { learn: true })
      if (!it) return
      setItem(it)
      setSaved(aisle)
      noteAction()
      notifyListChanged(it.listId)
    })

  const remove = () =>
    run(async () => {
      await repos.items.remove(item.id)
      notifyListChanged(item.listId)
      setNotice({
        text: `${displayName(item.name)} removed`,
        undo: async () => {
          await repos.items.restore(item.id)
          notifyListChanged(item.listId)
        },
      })
      close()
    })

  const amountLabel = amountText(item.qty, item.unit)
  return (
    <Sheet visible onClose={close}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <Body size="display" style={{ flexShrink: 1 }}>{displayName(item.name)}</Body>
        {amountLabel ? <Label tone="ink3">{amountLabel}</Label> : null}
      </View>
      <Label tone="ink3" style={{ marginTop: 16, marginBottom: 12 }}>Move to aisle</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {order.map((a) => (
          <CapsPill key={a} label={aisleLabel(a, labels)} inverted={a === item.aisle} onPress={() => void pickAisle(a)} />
        ))}
      </View>
      {saved ? (
        <View style={{ marginTop: 22 }}>
          <Hair strong />
          <Body style={{ marginTop: 16 }} accessibilityLiveRegion="polite">
            {`Saved. ${displayName(item.name)} goes in `}
            <Body color={accentText}>{aisleLabel(saved, labels)}</Body>
            {' from now on.'}
          </Body>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
        <CapsPill label="Edit" onPress={() => router.replace(`/item-edit/${item.id}`)} />
        <CapsPill label="Remove" onPress={() => void remove()} />
      </View>
      {failed ? <Body size="secondary" tone="warn" style={{ marginTop: 10 }}>{"Couldn't save that. Try again."}</Body> : null}
    </Sheet>
  )
}
