// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** MORE → Stores: the stores, and a slab to add one. Aisle order is one tap away on each. */
import { useCallback, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { Body, Label, Screen, Slab } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { Field, Header, Hairline, ErrorLine, Note, TextAction, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'

export function StoresScreen() {
  const repos = useRepos()
  const { data: loaded, failed, reload } = useLoad(async () => {
    const stores = await repos.stores.all()
    const lists = await repos.lists.all()
    return stores.map((s) => ({ ...s, lists: lists.filter((l) => l.storeId === s.id).length }))
  }, [repos])
  const stores = loaded
  // coming back from a store's page: the list has to show the one just added
  useFocusEffect(useCallback(() => reload(), [])) // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function create() {
    const n = name.trim()
    if (!n) return
    try {
      const s = await repos.stores.create({ name: n })
      setName('')
      setAdding(false)
      router.push({ pathname: '/stores/[id]', params: { id: s.id } })
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  const typed = name.trim()
  return (
    <Screen
      mode="theme"
      scroll
      footer={
        adding ? (
          <Slab label="New store" figure={{ value: typed ? `Add ${typed}` : 'Type a name' }} variant={typed ? 'primary' : 'ghost'} onPress={typed ? () => void create() : undefined} />
        ) : (
          <Slab label="Stores" figure={{ value: 'New store' }} onPress={() => setAdding(true)} />
        )
      }
    >
      <Header title="Stores" action={{ label: 'Close', onPress: goBack }} />
      {adding || stores?.length ? <Note tone="ink2">{adding ? 'After you add it, its aisle order opens so you can set it up.' : 'Each store has its own aisle order. A new store opens its order for you to set.'}</Note> : null}

      {adding ? (
        <View style={{ marginTop: 8, gap: 8 }}>
          <Field value={name} onChangeText={setName} placeholder="Name of the store, like Corner Market" accessibilityLabel="Name of the store" autoFocus onSubmitEditing={() => void create()} returnKeyType="done" />
          <TextAction label="Cancel" onPress={() => { setAdding(false); setName('') }} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}

      {stores?.length === 0 && !adding ? (
        <Body tone="ink2" style={{ marginTop: 24 }}>
          A store is the order its aisles come in. Add yours and Pantri sorts the list the way you walk, then learns the order from your shops.
        </Body>
      ) : null}

      <View style={{ marginTop: 16 }}>
        {stores?.map((s) => (
          <View key={s.id}>
            <Hairline />
            <Pressable
              onPress={() => router.push({ pathname: '/stores/[id]', params: { id: s.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}, aisle order`}
              style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <Body strong style={{ flexShrink: 1 }}>{s.name}</Body>
              <Label tone="ink3">{s.lists === 0 ? 'Aisle order' : `${s.lists} ${s.lists === 1 ? 'list' : 'lists'}`}</Label>
            </Pressable>
          </View>
        ))}
        {stores?.length ? <Hairline /> : null}
      </View>
      {error || failed ? <ErrorLine style={{ marginTop: 16 }}>{error ?? "Couldn't read your stores."}</ErrorLine> : null}
    </Screen>
  )
}
