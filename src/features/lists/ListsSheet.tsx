// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useState } from 'react'
import { PanResponder, Pressable, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Sheet, Slab, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import { resolveCurrentList } from '../../data/current'
import { LOCAL } from '../../data/keys'
import type { List } from '../../data/types'
import { leaveShare, notifyListChanged } from '../../share'
import { dueLabel } from '../list/format'
import { CapsPill, LabelButton } from '../list/ui'
import { StorePickerSheet } from '../stores/StorePickerSheet'
import { dragTarget, dueChoices, moveId, nextListName } from './names'

const ROW_H = 72

interface Row {
  list: List
  open: number
  storeName: string | null
}

/**
 * The Lists sheet: a tap makes a list current and closes (1 tap); hold for Rename, Store, Due, Delete;
 * drag the handle to reorder; NEW LIST makes "List 2" (or the next free number), makes it current and asks for its name.
 */
export function ListsSheet() {
  const repos = useRepos()
  const router = useRouter()
  const { palette } = useTheme()
  const [rows, setRows] = useState<Row[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [mode, setMode] = useState<'menu' | 'due' | 'delete' | 'rename'>('menu')
  const [storeFor, setStoreFor] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    const lists = await repos.lists.all()
    const stores = new Map((await repos.stores.all()).map((s) => [s.id, s.name]))
    const out: Row[] = []
    for (const list of lists) {
      const items = await repos.items.forList(list.id, { includeChecked: false })
      out.push({ list, open: items.filter((i) => !i.unavailable).length, storeName: list.storeId ? (stores.get(list.storeId) ?? null) : null })
    }
    setRows(out)
    setCurrentId((await resolveCurrentList(repos)).id)
  }, [repos])
  useEffect(() => {
    let live = true
    void (async () => {
      if (live) await load()
    })()
    return () => {
      live = false
    }
  }, [load])

  const close = () => router.back()
  const run = async (fn: () => Promise<void>) => {
    try {
      setFailed(false)
      await fn()
    } catch {
      setFailed(true)
    }
  }

  const choose = (id: string) =>
    run(async () => {
      await repos.local.set(LOCAL.currentList, id)
      close()
    })

  const startMenu = (id: string) => {
    setMenu((m) => (m === id ? null : id))
    setMode('menu')
  }

  const rename = (id: string) =>
    run(async () => {
      if (name.trim()) await repos.lists.update(id, { name })
      setMenu(null)
      setMode('menu')
      await load()
      notifyListChanged(id)
    })

  const setDue = (id: string, at: number | null) =>
    run(async () => {
      await repos.lists.update(id, { dueAt: at })
      setMenu(null)
      await load()
      notifyListChanged(id)
    })

  const remove = (row: Row) =>
    run(async () => {
      // a shared list is left first: the others keep it
      if (row.list.shareId) await leaveShare(repos, row.list.id)
      await repos.lists.remove(row.list.id)
      await repos.local.remove(LOCAL.walk(row.list.id))
      setMenu(null)
      await resolveCurrentList(repos) // the last list is replaced by "Shopping list"
      await load()
    })

  const newList = () =>
    run(async () => {
      const l = await repos.lists.create({ name: nextListName(rows.map((r) => r.list.name)) })
      await repos.local.set(LOCAL.currentList, l.id)
      await load()
      setName(l.name)
      setMenu(l.id)
      setMode('rename')
    })

  const reorder = (id: string, dy: number) => {
    const from = rows.findIndex((r) => r.list.id === id)
    const to = dragTarget(from, dy, ROW_H, rows.length)
    if (from < 0 || to === from) return
    const ids = moveId(rows.map((r) => r.list.id), from, to)
    setRows((rs) => ids.map((i) => rs.find((r) => r.list.id === i)!))
    void run(async () => {
      await repos.lists.reorder(ids)
    })
  }

  const [dues] = useState(() => dueChoices(Date.now()))

  return (
    <Sheet visible onClose={close}>
      <Label tone="ink3" style={{ marginBottom: 6 }}>Your lists</Label>
      <Body size="secondary" tone="ink3" style={{ marginBottom: 8 }}>Tap a list to open it. Edit to rename it.</Body>
      {rows.map((r, idx) => {
        const current = r.list.id === currentId
        const sub = [`${r.open} to get`, r.storeName, r.list.dueAt != null ? dueLabel(r.list.dueAt) : null, r.list.shareId ? 'Shared' : null].filter(Boolean).join(' · ')
        const dragging = drag?.id === r.list.id
        return (
          <View key={r.list.id} style={dragging ? { transform: [{ translateY: drag.dy }], zIndex: 5, backgroundColor: palette.sheet } : undefined}>
            <View
              style={{
                minHeight: ROW_H,
                flexDirection: 'row',
                alignItems: 'center',
                borderTopWidth: 1,
                borderTopColor: palette.hair2,
              }}
            >
              <View
                accessible={false}
                style={{ width: 8, height: 8, borderRadius: 4, marginRight: 12, backgroundColor: current ? palette.ink : 'transparent' }}
              />
              {menu === r.list.id && mode === 'rename' ? (
                <TextInput
                  autoFocus
                  accessibilityLabel="List name"
                  value={name}
                  onChangeText={setName}
                  onSubmitEditing={() => void rename(r.list.id)}
                  onBlur={() => void rename(r.list.id)}
                  returnKeyType="done"
                  selectTextOnFocus
                  selectionColor={palette.ink3}
                  cursorColor={palette.ink}
                  selectionHandleColor={palette.ink}
                  style={{ flex: 1, fontFamily: fontFamily.wordMedium, fontSize: 17, color: palette.ink, minHeight: 44, borderBottomWidth: 1, borderBottomColor: palette.hair }}
                />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${r.list.name}. ${sub}`}
                  accessibilityState={{ selected: current }}
                  accessibilityActions={[{ name: 'longpress', label: 'Rename, store, due date or delete' }]}
                  onAccessibilityAction={() => startMenu(r.list.id)}
                  onPress={() => void choose(r.list.id)}
                  onLongPress={() => startMenu(r.list.id)}
                  delayLongPress={350}
                  style={{ flex: 1, minHeight: ROW_H, justifyContent: 'center' }}
                >
                  <Body strong numberOfLines={1}>{r.list.name}</Body>
                  <Label tone="ink3" numberOfLines={1} style={{ marginTop: 4 }}>{sub}</Label>
                </Pressable>
              )}
              {menu === r.list.id && mode === 'rename' ? null : (
                <LabelButton label={menu === r.list.id ? 'Done' : 'Edit'} tone="ink3" accessibilityLabel={`Edit ${r.list.name}: rename, store, due date, delete`} onPress={() => startMenu(r.list.id)} />
              )}
              <DragHandle
                name={r.list.name}
                onMove={(dy) => setDrag({ id: r.list.id, dy })}
                onDrop={(dy) => {
                  setDrag(null)
                  reorder(r.list.id, dy)
                }}
                onStep={(dir) => {
                  const to = idx + dir
                  if (to < 0 || to >= rows.length) return
                  const ids = moveId(rows.map((x) => x.list.id), idx, to)
                  setRows((rs) => ids.map((i) => rs.find((x) => x.list.id === i)!))
                  void run(async () => void (await repos.lists.reorder(ids)))
                }}
              />
            </View>
            {menu === r.list.id && mode !== 'rename' ? (
              <View style={{ paddingBottom: 14 }}>
                {mode === 'menu' ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                    <CapsPill label="Rename" onPress={() => { setName(r.list.name); setMode('rename') }} />
                    <CapsPill label="Store" onPress={() => setStoreFor(r.list.id)} />
                    <CapsPill label="Due" onPress={() => setMode('due')} />
                    <CapsPill label="Delete" onPress={() => setMode('delete')} />
                  </View>
                ) : null}
                {mode === 'due' ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                    {dues.map((d) => (
                      <CapsPill key={d.label} label={d.label} onPress={() => void setDue(r.list.id, d.at)} />
                    ))}
                  </View>
                ) : null}
                {mode === 'delete' ? (
                  <View>
                    <Body>
                      {r.list.shareId
                        ? `Delete ${r.list.name} on this phone? The others keep it.`
                        : `Delete ${r.list.name} and its ${r.open} ${r.open === 1 ? 'item' : 'items'}?`}
                    </Body>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      <CapsPill label="Delete" onPress={() => void remove(r)} style={{ flex: 1 }} />
                      <CapsPill label="Keep" onPress={() => setMode('menu')} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        )
      })}
      {failed ? <Body size="secondary" tone="warn" style={{ marginTop: 10 }}>{"Couldn't save that. Try again."}</Body> : null}
      <View style={{ marginTop: 16, marginHorizontal: -20 }}>
        <Slab label="Lists" figure={{ value: 'New list' }} inset={false} onPress={() => void newList()} />
      </View>
      <StorePickerSheet
        listId={storeFor ?? ''}
        visible={storeFor !== null}
        onClose={() => {
          setStoreFor(null)
          void load()
        }}
      />
    </Sheet>
  )
}

function makeResponder(h: { onMove: (dy: number) => void; onDrop: (dy: number) => void }) {
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => h.onMove(g.dy),
    onPanResponderRelease: (_, g) => h.onDrop(g.dy),
    onPanResponderTerminate: (_, g) => h.onDrop(g.dy),
  })
}

/** The drag handle of a row: three lines, labelled for TalkBack with Move up and Move down actions. */
function DragHandle({ name, onMove, onDrop, onStep }: { name: string; onMove: (dy: number) => void; onDrop: (dy: number) => void; onStep: (dir: -1 | 1) => void }) {
  const { palette } = useTheme()
  // the responder is made once; it reaches the latest callbacks through a holder it was given
  const [latest] = useState(() => ({ onMove, onDrop }))
  useEffect(() => {
    Object.assign(latest, { onMove, onDrop })
  })
  const [responder] = useState(() => makeResponder(latest))
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Reorder ${name}`}
      accessibilityActions={[{ name: 'increment', label: 'Move up' }, { name: 'decrement', label: 'Move down' }]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? -1 : 1)}
      style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center', gap: 4 }}
    >
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 18, height: 2, backgroundColor: palette.ink3 }} />
      ))}
    </View>
  )
}
