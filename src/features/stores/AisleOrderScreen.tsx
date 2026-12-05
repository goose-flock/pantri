// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * A store's aisle order: the aisles as rows with a drag handle, saved on drop; `OTHER` fixed last. Hold a
 * row to label the aisle ("Aisle 4: tins"). TalkBack gets "Move up" and "Move down". No slab: every change saves at once.
 */
import { useEffect, useRef, useState } from 'react'
import { PanResponder, Pressable, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Body, Label, Screen, Sheet, tick, useTheme } from '@goose/ui-native'
import { CapsPill } from '../list/ui'
import { useRepos } from '../../app/_db'
import { AISLE_LABELS, DEFAULT_AISLE_ORDER, isAisle } from '../../domain/categories'
import { Field, Header, Hairline, ErrorLine, Note, TextAction, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'
import { moved, rowOffset, targetIndex } from './reorder'

const ROW_H = 56

const nameOf = (aisle: string, labels: Record<string, string>): string => labels[aisle] ?? (isAisle(aisle) ? AISLE_LABELS[aisle] : aisle)

interface Loaded {
  name: string
  order: string[]
  labels: Record<string, string>
}

export function AisleOrderScreen() {
  const repos = useRepos()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, failed } = useLoad<Loaded | null>(async () => {
    const store = await repos.stores.get(id)
    return store ? { name: store.name, order: await repos.stores.aisleOrder(id), labels: await repos.stores.labels(id) } : null
  }, [repos, id])
  if (data === null) {
    return (
      <Screen mode="theme">
        <Header title="Aisle order" action={{ label: 'Back', onPress: goBack }} />
        {failed ? <ErrorLine style={{ marginTop: 16 }}>Couldn&apos;t read this store.</ErrorLine> : null}
      </Screen>
    )
  }
  return <OrderEditor id={id} initial={data} />
}

function OrderEditor({ id, initial }: { id: string; initial: Loaded }) {
  const repos = useRepos()
  const [storeName, setStoreName] = useState(initial.name)
  const [order, setOrder] = useState<string[]>(initial.order)
  const [labels, setLabels] = useState<Record<string, string>>(initial.labels)
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null)
  const [labelFor, setLabelFor] = useState<string | null>(null)
  const [labelText, setLabelText] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved = useRef(initial.name)

  async function refresh() {
    setOrder(await repos.stores.aisleOrder(id))
    setLabels(await repos.stores.labels(id))
  }

  // 'other' is fixed last: only the rest can move.
  const movable = order.filter((a) => a !== 'other')

  async function drop(from: number, to: number) {
    if (from === to) return
    setOrder([...moved(movable, from, to), 'other'])
    try {
      await repos.stores.moveAisle(id, movable[from], to)
    } catch {
      setError("Couldn't save the new order.")
    }
    await refresh()
  }

  async function renameStore() {
    const n = storeName.trim()
    if (!n || n === saved.current) return setStoreName(saved.current)
    await repos.stores.update(id, { name: n })
    saved.current = n
  }

  async function saveLabel(value: string | null) {
    if (!labelFor) return
    try {
      await repos.stores.setLabel(id, labelFor, value)
      setLabelFor(null)
      await refresh()
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  async function reset() {
    await repos.stores.setAisleOrder(id, DEFAULT_AISLE_ORDER)
    await refresh()
  }

  async function remove() {
    await repos.stores.remove(id)
    goBack()
  }

  return (
    <Screen mode="theme" scroll>
      <Header title="Aisle order" action={{ label: 'Back', onPress: goBack }} />

      <View style={{ marginTop: 8, gap: 8 }}>
        <Label tone="ink2">Store</Label>
        <Field value={storeName} onChangeText={setStoreName} onBlur={() => void renameStore()} onSubmitEditing={() => void renameStore()} accessibilityLabel="Name of the store" returnKeyType="done" />
        <Note>Pantri also learns this order from your walks here, and asks before it changes it.</Note>
      </View>

      <Note tone="ink2" style={{ marginTop: 16 }}>Drag the handle to move an aisle. Hold an aisle to give it your store&apos;s name, like Aisle 4: tins.</Note>

      <View style={{ marginTop: 16 }}>
        <Hairline />
        <View style={{ height: ROW_H * movable.length }}>
          {movable.map((aisle, i) => (
            <AisleRow
              key={aisle}
              aisle={aisle}
              name={nameOf(aisle, labels)}
              index={i}
              count={movable.length}
              drag={drag}
              onDrag={setDrag}
              onDrop={drop}
              onLabel={() => {
                setLabelFor(aisle)
                setLabelText(labels[aisle] ?? '')
              }}
            />
          ))}
        </View>
        <Hairline />
        <View style={{ height: ROW_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Body>{nameOf('other', labels)}</Body>
          <Label tone="ink3">Always last</Label>
        </View>
        <Hairline />
      </View>

      <View style={{ marginTop: 24, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <CapsPill label="Reset to usual order" onPress={() => void reset()} />
        {!confirmDelete ? <CapsPill label="Delete store" onPress={() => setConfirmDelete(true)} /> : null}
      </View>
      {confirmDelete ? (
        <View style={{ marginTop: 16, gap: 12 }}>
          <Body>{`Delete ${storeName || 'this store'}? Lists that use it go back to the usual order.`}</Body>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <CapsPill label="Cancel" onPress={() => setConfirmDelete(false)} />
            <CapsPill label="Delete store" inverted onPress={() => void remove()} />
          </View>
        </View>
      ) : null}
      {error ? <ErrorLine style={{ marginTop: 16 }}>{error}</ErrorLine> : null}
      <View style={{ height: 32 }} />

      <Sheet visible={labelFor !== null} onClose={() => setLabelFor(null)} scroll={false}>
        <Label>Label this aisle</Label>
        <Body tone="ink2" style={{ marginTop: 8 }}>{labelFor ? `What ${storeName || 'the store'} calls ${labelFor && isAisle(labelFor) ? AISLE_LABELS[labelFor] : labelFor}.` : ''}</Body>
        <View style={{ marginTop: 12 }}>
          <Field value={labelText} onChangeText={setLabelText} placeholder="Aisle 4: tins" accessibilityLabel="Aisle label" autoFocus onSubmitEditing={() => void saveLabel(labelText.trim() || null)} returnKeyType="done" />
        </View>
        <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <CapsPill label="Save" inverted onPress={() => void saveLabel(labelText.trim() || null)} />
          {labelFor && labels[labelFor] ? <TextAction label="Use the usual name" onPress={() => void saveLabel(null)} /> : null}
        </View>
      </Sheet>
    </Screen>
  )
}

function AisleRow({
  aisle,
  name,
  index,
  count,
  drag,
  onDrag,
  onDrop,
  onLabel,
}: {
  aisle: string
  name: string
  index: number
  count: number
  drag: { from: number; dy: number } | null
  onDrag(d: { from: number; dy: number } | null): void
  onDrop(from: number, to: number): void
  onLabel(): void
}) {
  const { palette } = useTheme()
  // The responder is made once; the handlers it calls are always the latest.
  const latest = useRef({ index, count, onDrag, onDrop })
  useEffect(() => {
    latest.current = { index, count, onDrag, onDrop }
  })
  // The closures only read `latest` when a touch event arrives, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          tick()
          latest.current.onDrag({ from: latest.current.index, dy: 0 })
        },
        onPanResponderMove: (_e, g) => latest.current.onDrag({ from: latest.current.index, dy: g.dy }),
        onPanResponderRelease: (_e, g) => {
          const { index: from, count: n, onDrag: set, onDrop: done } = latest.current
          set(null)
          done(from, targetIndex(from, g.dy, ROW_H, n))
        },
        onPanResponderTerminate: () => latest.current.onDrag(null),
      }),
  )

  const active = drag?.from === index
  const over = drag ? targetIndex(drag.from, drag.dy, ROW_H, count) : 0
  const y = drag ? (active ? Math.max(-index * ROW_H, Math.min((count - 1 - index) * ROW_H, drag.dy)) : rowOffset(index, drag.from, over, ROW_H)) : 0

  return (
    <View
      style={{
        position: 'absolute',
        top: index * ROW_H,
        left: 0,
        right: 0,
        height: ROW_H,
        transform: [{ translateY: y }],
        zIndex: active ? 2 : 0,
        backgroundColor: active ? palette.raise : 'transparent',
        borderBottomWidth: 1,
        borderBottomColor: palette.hair2,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Pressable
        onLongPress={onLabel}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={`${name}, position ${index + 1} of ${count}`}
        accessibilityActions={[
          { name: 'moveUp', label: 'Move up' },
          { name: 'moveDown', label: 'Move down' },
          { name: 'label', label: 'Label this aisle' },
        ]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName
          if (a === 'moveUp' && index > 0) onDrop(index, index - 1)
          else if (a === 'moveDown' && index < count - 1) onDrop(index, index + 1)
          else if (a === 'label') onLabel()
        }}
        style={{ flex: 1, height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 14 }}
      >
        <Label tone="ink3" style={{ width: 24 }}>{String(index + 1).padStart(2, '0')}</Label>
        <Body style={{ flex: 1 }}>{name}</Body>
      </Pressable>
      <View
        {...pan.panHandlers}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{ width: 56, height: ROW_H, alignItems: 'center', justifyContent: 'center' }}
      >
        <View style={{ gap: 4 }}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={{ width: 20, height: 2, backgroundColor: palette.ink3 }} />
          ))}
        </View>
      </View>
    </View>
  )
}
