// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The store picker, opened from the store chip: tap a store to use it for this list (1 tap), `NO STORE ·
 * USUAL ORDER`, and a field for a new one. Typing shows the slab `ADD <NAME>`. Stores are typed by name: no location.
 */
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { Body, Egg, Label, Sheet, Slab, useTheme } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { Field } from '../settings/parts'
import { useLoad } from '../settings/useLoad'

export interface StorePickerSheetProps {
  listId: string
  visible: boolean
  onClose(): void
}

export function StorePickerSheet({ listId, visible, onClose }: StorePickerSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} scroll={false}>
      {/* Mounted only while the sheet is open, so every opening reads the stores afresh and starts with an empty field. */}
      <PickerBody listId={listId} onClose={onClose} />
    </Sheet>
  )
}

function PickerBody({ listId, onClose }: { listId: string; onClose(): void }) {
  const repos = useRepos()
  const { data, failed } = useLoad(async () => ({ stores: await repos.stores.all(), current: (await repos.lists.get(listId))?.storeId ?? null }), [repos, listId])
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const stores = data?.stores ?? []

  async function choose(storeId: string | null) {
    try {
      await repos.lists.update(listId, { storeId })
      onClose()
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  async function addStore() {
    const n = name.trim()
    if (!n) return
    // A store with this name is used, not made twice.
    const same = stores.find((s) => s.name.toLowerCase() === n.toLowerCase())
    try {
      const store = same ?? (await repos.stores.create({ name: n }))
      await repos.lists.update(listId, { storeId: store.id })
      onClose()
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  const typed = name.trim()
  const shownError = error ?? (failed ? "Couldn't read your stores." : null)

  return (
    <>
      <Label>Store</Label>
      <ScrollView style={{ maxHeight: 320, marginTop: 8 }} bounces={false} keyboardShouldPersistTaps="handled">
        {stores.map((s) => (
          <Row key={s.id} label={s.name} on={s.id === data?.current} onPress={() => void choose(s.id)} />
        ))}
        <Row label="No store · usual order" on={data !== null && data.current === null} onPress={() => void choose(null)} />
      </ScrollView>
      <View style={{ marginTop: 12, gap: 8 }}>
        <Field value={name} onChangeText={setName} placeholder="New store" accessibilityLabel="New store" onSubmitEditing={() => void addStore()} returnKeyType="done" />
        {shownError ? <Body size="secondary" tone="warn" accessibilityLiveRegion="polite">{shownError}</Body> : null}
      </View>
      {typed ? (
        <View style={{ marginHorizontal: -20, marginTop: 12 }}>
          <Slab label="New store" figure={{ value: `Add ${typed}` }} onPress={() => void addStore()} inset={false} />
        </View>
      ) : null}
    </>
  )
}

function Row({ label, on, onPress }: { label: string; on: boolean; onPress(): void }) {
  const { palette } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14 }}
    >
      <Egg state={on ? 'done' : 'planned'} size={18} color={on ? palette.ink : undefined} label={null} />
      <Body style={{ flex: 1 }} strong={on}>{label}</Body>
    </Pressable>
  )
}
