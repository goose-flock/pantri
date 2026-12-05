// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Screen, Slab, ThemeProvider } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import type { Item, List } from '../../data/types'
import { parseQuantityText } from '../../domain/parse'
import { notifyListChanged } from '../../share'
import { displayName } from '../list/format'
import { setNotice } from '../list/notice'
import { CapsPill } from '../list/ui'
import { useKeyboardInset } from '../list/useKeyboardInset'
import { Field, Header, Hairline } from '../settings/parts'
import { noteAction } from '../walk/foreground'
import { useWalkTheme } from '../walk/useWalkMode'

/** Edit an item: its own screen, opened from the item sheet. Name, amount, note, Not here, move to another list. */
export function EditItemScreen({ id }: { id: string }) {
  const repos = useRepos()
  const router = useRouter()
  const [item, setItem] = useState<Item | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void repos.items.get(id).then((i) => live && setItem(i))
    return () => {
      live = false
    }
  }, [repos, id])
  const mode = useWalkTheme(item?.listId ?? null)
  useEffect(() => {
    if (item === null) router.back()
  }, [item, router])
  if (!item) return <Screen mode="theme" />
  return (
    <ThemeProvider mode={mode}>
      <Editor first={item} mode={mode} />
    </ThemeProvider>
  )
}

/** The amount as the field shows it for editing: "2 kg", "3", "". */
function amountField(i: Pick<Item, 'qty' | 'unit'>): string {
  if (i.qty == null) return ''
  return i.unit ? `${i.qty} ${i.unit}` : String(i.qty)
}

function Editor({ first, mode }: { first: Item; mode: 'black' | 'theme' }) {
  const repos = useRepos()
  const router = useRouter()
  const kb = useKeyboardInset()
  const [item, setItem] = useState(first)
  // the list shows the first letter up: so does the field, and the name is only written when it was changed
  const shownName = displayName(first.name)
  const [name, setName] = useState(shownName)
  const [amount, setAmount] = useState(amountField(first))
  const [note, setNote] = useState(first.note ?? '')
  const [moving, setMoving] = useState(false)
  const [lists, setLists] = useState<List[]>([])
  const [failed, setFailed] = useState(false)

  const changed = name !== shownName || amount !== amountField(item) || note !== (item.note ?? '')
  const run = async (fn: () => Promise<void>) => {
    try {
      setFailed(false)
      await fn()
    } catch {
      setFailed(true)
    }
  }
  const done = () => router.back()

  const save = () =>
    run(async () => {
      const patch: Parameters<typeof repos.items.update>[1] = {}
      if (name !== shownName && name.trim()) patch.name = name
      if (note !== (item.note ?? '')) patch.note = note
      if (amount !== amountField(item)) {
        const q = parseQuantityText(amount)
        if (q) {
          patch.qty = q.qty
          patch.unit = q.unit
        } else {
          patch.qty = null
          patch.unit = null
          // text that is not an amount stays as typed, in the note
          if (amount.trim()) patch.note = [patch.note ?? note, amount.trim()].filter(Boolean).join('; ')
        }
      }
      const it = await repos.items.update(item.id, patch)
      if (!it) return
      noteAction()
      notifyListChanged(it.listId)
      done()
    })

  const toggleNotHere = () =>
    run(async () => {
      const it = await repos.items.setUnavailable(item.id, !item.unavailable)
      if (it) setItem(it)
      noteAction()
      notifyListChanged(item.listId)
    })

  const openMove = async () => {
    setLists((await repos.lists.all()).filter((l) => l.id !== item.listId))
    setMoving((m) => !m)
  }
  // add to the target, then remove from the source: never items.move, which would leave a shared list without a tombstone
  const moveTo = (to: List) =>
    run(async () => {
      const added = await repos.items.add(to.id, {
        name: item.name, qty: item.qty, unit: item.unit, aisle: item.aisle, note: item.note, priceCents: item.priceCents,
        sourceApp: item.sourceApp, sourceRef: item.sourceRef, sourceTitle: item.sourceTitle, addedBy: item.addedBy,
      })
      await repos.items.remove(item.id)
      notifyListChanged(item.listId)
      notifyListChanged(to.id)
      setNotice({
        text: `${displayName(item.name)} moved to ${to.name}`,
        undo: async () => {
          await repos.items.restore(item.id)
          // a merged add changed an existing line: only a row we created is taken back
          if (!added.merged) await repos.items.remove(added.item.id)
          notifyListChanged(item.listId)
          notifyListChanged(to.id)
        },
      })
      done()
    })

  return (
    <Screen
      mode={mode}
      scroll
      footer={
        <View style={{ marginBottom: kb }}>
          {changed ? <Slab label="Edit" figure={{ value: 'Save' }} onPress={() => void save()} /> : null}
        </View>
      }
    >
      <Header title="Edit item" action={{ label: 'Cancel', onPress: done }} />
      <Labeled label="Name">
        <Field value={name} onChangeText={setName} accessibilityLabel="Name" />
      </Labeled>
      <Labeled label="Amount">
        <Field value={amount} onChangeText={setAmount} placeholder="2 kg" accessibilityLabel="Amount" />
      </Labeled>
      <Labeled label="Note">
        <Field value={note} onChangeText={setNote} accessibilityLabel="Note" />
      </Labeled>
      <Hairline style={{ marginTop: 20 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <CapsPill label="Not here" inverted={item.unavailable} onPress={() => void toggleNotHere()} />
        <CapsPill label="Move to another list" inverted={moving} onPress={() => void openMove()} />
      </View>
      {moving ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          {lists.length === 0 ? <Body size="secondary" tone="ink2">There is no other list yet.</Body> : null}
          {lists.map((l) => (
            <CapsPill key={l.id} label={l.name} onPress={() => void moveTo(l)} />
          ))}
        </View>
      ) : null}
      {failed ? <Body size="secondary" tone="warn" style={{ marginTop: 10 }}>{"Couldn't save that. Try again."}</Body> : null}
      <View style={{ height: 24 }} />
    </Screen>
  )
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 16, gap: 4 }}>
      <Label tone="ink3">{label}</Label>
      {children}
    </View>
  )
}
