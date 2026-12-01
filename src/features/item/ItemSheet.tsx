// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Sheet, Slab, ThemeProvider, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import type { Item, List } from '../../data/types'
import { parseQuantityText } from '../../domain/parse'
import { notifyListChanged } from '../../share'
import { amountText, aisleLabel, displayName } from '../list/format'
import { setNotice } from '../list/notice'
import { CapsPill, Hair, LabelButton } from '../list/ui'
import { useKeyboardInset } from '../list/useKeyboardInset'
import { noteAction } from '../walk/foreground'
import { useWalkTheme } from '../walk/useWalkMode'

/**
 * The item sheet: opens on the most common fix, the aisle. Two taps fix an aisle: hold,
 * pill. In walk mode it is dark, like the screen under it.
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
  const kb = useKeyboardInset()
  const [item, setItem] = useState(first)
  const [order, setOrder] = useState<string[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(first.name)
  const [amount, setAmount] = useState(amountField(first))
  const [note, setNote] = useState(first.note ?? '')
  const [moving, setMoving] = useState(false)
  const [lists, setLists] = useState<List[]>([])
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
  const changed = name !== item.name || amount !== amountField(item) || note !== (item.note ?? '')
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

  const save = () =>
    run(async () => {
      const patch: Parameters<typeof repos.items.update>[1] = {}
      if (name !== item.name) patch.name = name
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
      setItem(it)
      setName(it.name)
      setAmount(amountField(it))
      setNote(it.note ?? '')
      noteAction()
      notifyListChanged(it.listId)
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
      close()
    })

  const amountLabel = amountText(item.qty, item.unit)
  return (
    <Sheet visible onClose={close}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Label tone="ink3">Move to</Label>
        {amountLabel ? <Label tone="ink3">{amountLabel}</Label> : null}
      </View>
      <Body size="display" style={{ marginTop: 6, marginBottom: 20 }}>{displayName(item.name)}</Body>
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
      <View style={{ flexDirection: 'row', gap: 24, marginTop: 8 }}>
        <LabelButton label="Edit" align="left" onPress={() => setEditing((e) => !e)} />
        <LabelButton label="Remove" align="left" onPress={() => void remove()} />
      </View>
      {editing ? (
        <View style={{ marginTop: 8 }}>
          <Hair />
          <Field label="Name" value={name} onChange={setName} />
          <Field label="Amount" value={amount} onChange={setAmount} placeholder="2 kg" />
          <Field label="Note" value={note} onChange={setNote} multiline />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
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
          {changed ? (
            <View style={{ marginTop: 16, marginHorizontal: -20 }}>
              <Slab label="Edit" figure={{ value: 'Save' }} inset={false} onPress={() => void save()} />
            </View>
          ) : null}
          <View style={{ height: kb }} />
        </View>
      ) : failed ? (
        <Body size="secondary" tone="warn" style={{ marginTop: 10 }}>{"Couldn't save that. Try again."}</Body>
      ) : null}
    </Sheet>
  )
}

/** The amount as the field shows it for editing: "2 kg", "3", "". */
function amountField(i: Pick<Item, 'qty' | 'unit'>): string {
  if (i.qty == null) return ''
  return i.unit ? `${i.qty} ${i.unit}` : String(i.qty)
}

function Field({ label, value, onChange, placeholder, multiline }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  const { palette } = useTheme()
  return (
    <Pressable accessible={false} style={{ paddingTop: 14 }}>
      <Label tone="ink3">{label}</Label>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={palette.ink3}
        multiline={multiline}
        style={{ fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink, minHeight: 44, borderBottomWidth: 1, borderBottomColor: palette.hair, paddingHorizontal: 0, paddingVertical: 8 }}
      />
    </Pressable>
  )
}
