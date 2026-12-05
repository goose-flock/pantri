// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, ScrollView, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Screen, Slab, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import { resolveCurrentList } from '../../data/current'
import { LOCAL } from '../../data/keys'
import type { CombineMode } from '../../data/repo/item'
import type { Item, Trip } from '../../data/types'
import { canonicalKey } from '../../domain/text'
import { currentEntry, suggestNames } from '../../domain/suggest'
import { bulkAdd, listView } from '../../service/kitchen'
import { notifyListChanged } from '../../share'
import { CapsPill, CapsSegmented, Hair, LabelButton } from '../list/ui'
import { useKeyboardInset } from '../list/useKeyboardInset'
import { setNotice } from '../list/notice'
import { noteAction } from '../walk/foreground'
import { onPendingText, takePendingText } from './pending'
import { previewEntries, SHARED_LIST_LIMIT, type PreviewContext } from './preview'
import { isCompound } from '../../domain/compounds'
import { separatorSegments } from './separators'
import { aisleLabel } from '../list/format'

const PREVIEW_DELAY_MS = 150
const DRAFT_DELAY_MS = 400

interface Loaded {
  listId: string
  listName: string
  storeName: string | null
  shared: boolean
  open: Item[]
  liveItems: number
  aisleOrder: string[]
  labels: Record<string, string>
  overrides: Map<string, string>
  deviceName: string | null
}

/**
 * Writing: a full-screen view for the whole week at once, with a live aisle
 * preview, the "already on the list" match and the slab docked on the keyboard. Two taps for any number of items.
 */
export function WriteScreen({ listIdParam }: { listIdParam: string }) {
  const repos = useRepos()
  const router = useRouter()
  const { accentText, palette } = useTheme()
  const kb = useKeyboardInset()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [text, setText] = useState('')
  const [typed, setTyped] = useState('')
  const [choices, setChoices] = useState<Record<string, CombineMode>>({})
  const [keyboard, setKeyboard] = useState(true)
  const [failed, setFailed] = useState(false)
  const [trips, setTrips] = useState<Trip[]>([])
  const busy = useRef(false)

  // load the list, its draft, and any text that came in through the share target
  useEffect(() => {
    let live = true
    void (async () => {
      const list = listIdParam === 'current' ? await resolveCurrentList(repos) : await repos.lists.get(listIdParam)
      const l = list ?? (await resolveCurrentList(repos))
      const v = await listView(repos, l.id)
      if (!v || !live) return
      const store = l.storeId ? await repos.stores.get(l.storeId) : null
      const items = await repos.items.forList(l.id)
      const name = await repos.local.get<string | null>(LOCAL.deviceName, null)
      const past = await repos.trips.forList(l.id, 20)
      const incoming = takePendingText()
      const draft = await repos.local.get<string>(LOCAL.draft(l.id), '')
      if (!live) return
      setTrips(past)
      setLoaded({
        listId: l.id,
        listName: l.name,
        storeName: store?.name ?? null,
        shared: !!l.shareId,
        open: v.open.flatMap((g) => g.items),
        liveItems: items.length,
        aisleOrder: v.aisleOrder,
        labels: v.labels,
        overrides: await repos.overrides.map(),
        deviceName: name || null,
      })
      const first = incoming ?? draft
      setText(first)
      setTyped(first)
      setKeyboard(incoming == null)
    })()
    return () => {
      live = false
    }
  }, [repos, listIdParam])

  // a share arriving while this view is open is appended
  useEffect(
    () =>
      onPendingText(() => {
        const t = takePendingText()
        if (t) setText((prev) => (prev.trim() ? `${prev.replace(/\s+$/, '')}\n${t}` : t))
      }),
    [],
  )

  // the preview follows the text 150 ms after the last keystroke
  useEffect(() => {
    const t = setTimeout(() => setTyped(text), PREVIEW_DELAY_MS)
    return () => clearTimeout(t)
  }, [text])

  // the draft: kept until it is added, so Cancel loses nothing
  const listId = loaded?.listId
  useEffect(() => {
    if (!listId) return
    const t = setTimeout(() => void (text.trim() ? repos.local.set(LOCAL.draft(listId), text) : repos.local.remove(LOCAL.draft(listId))), DRAFT_DELAY_MS)
    return () => clearTimeout(t)
  }, [repos, listId, text])

  const ctxFor = useCallback(
    (l: Loaded): PreviewContext => ({
      open: l.open,
      overrides: l.overrides,
      aisleOrder: l.aisleOrder,
      labels: l.labels,
      choices,
      sharedLiveItems: l.shared ? l.liveItems : null,
    }),
    [choices],
  )
  const preview = useMemo(() => (loaded ? previewEntries(typed, ctxFor(loaded)) : null), [loaded, typed, ctxFor])

  const entry = currentEntry(text)
  const suggestions = useMemo(
    () => (loaded ? suggestNames(entry.word, trips, loaded.open.map((i) => canonicalKey(i.name))) : []),
    [loaded, trips, entry.word],
  )
  const pick = (name: string) => {
    const sep = entry.head && !/\s$/.test(entry.head) ? ' ' : ''
    setText(`${entry.head}${sep}${name}, `)
  }

  // the guess was Other: the shopper names the aisle, and Pantri remembers it for this name
  const setAisleFor = async (name: string, aisle: string) => {
    try {
      await repos.overrides.set(name, aisle)
      const overrides = await repos.overrides.map()
      setLoaded((l) => (l ? { ...l, overrides } : l))
    } catch {
      setFailed(true)
    }
  }

  const cancel = () => {
    if (listId) void (text.trim() ? repos.local.set(LOCAL.draft(listId), text) : repos.local.remove(LOCAL.draft(listId)))
    router.back()
  }

  const add = async () => {
    if (!loaded || busy.current) return
    busy.current = true
    try {
      // the preview of exactly what is in the field now, so the indices match what bulkAdd parses
      const p = previewEntries(text, ctxFor(loaded))
      if (!p.slab || p.refused) return
      const before = new Map((await repos.items.forList(loaded.listId)).map((i) => [i.id, i]))
      const res = await bulkAdd(repos, loaded.listId, text, { combine: p.combine, skip: p.skip, addedBy: loaded.deviceName })
      await repos.local.remove(LOCAL.draft(loaded.listId))
      noteAction()
      notifyListChanged(loaded.listId)
      const listId = loaded.listId
      setNotice({
        text: p.toast ?? 'Added',
        // new lines go away again; a line that grew goes back to the amount it had
        undo: async () => {
          for (const it of res.added) {
            const was = before.get(it.id)
            if (was) await repos.items.update(it.id, { qty: was.qty, unit: was.unit, note: was.note })
            else await repos.items.remove(it.id)
          }
          notifyListChanged(listId)
        },
      })
      router.back()
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
    }
  }

  if (!loaded || !preview) return <Screen mode="theme" />
  const order = loaded.storeName ? `In ${loaded.storeName} order` : 'In the usual order'
  const segments = separatorSegments(text, isCompound)
  const field = {
    fontFamily: fontFamily.wordRegular,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: -0.14,
    minHeight: 72,
    maxHeight: 168,
    paddingVertical: 4,
    paddingHorizontal: 0,
    textAlignVertical: 'top' as const,
  }
  return (
    <Screen
      mode="theme"
      footer={
        <View style={{ marginBottom: kb }}>
          {preview.refused || failed ? (
            <View style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
              <Body size="secondary" tone="warn">{preview.refused ? `Shared lists hold up to ${SHARED_LIST_LIMIT} items.` : "Couldn't save that. Try again."}</Body>
            </View>
          ) : null}
          {preview.slab && !preview.refused ? <Slab label={preview.slab.label} figure={{ value: preview.slab.figure }} onPress={() => void add()} /> : null}
        </View>
      }
    >
      <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Label tone="ink" numberOfLines={1} style={{ flexShrink: 1 }}>{`Add to ${loaded.listName}`}</Label>
        <LabelButton label="Cancel" tone="ink3" onPress={cancel} />
      </View>
      <TextInput
        autoFocus={keyboard}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Your list"
        placeholder="Milk 2 l, eggs x12, bread"
        placeholderTextColor={palette.ink3}
        selectionColor={palette.ink3}
        cursorColor={palette.ink}
        selectionHandleColor={palette.ink}
        onChangeText={(t) => {
          setText(t)
          setFailed(false)
        }}
        style={[field, { color: palette.ink }]}
        {...(Platform.OS === 'web' ? { value: text } : {})}
      >
        {Platform.OS === 'web'
          ? undefined
          : segments.map((s, i) => (
              <Text key={i} style={[field, { color: s.sep ? accentText : palette.ink, minHeight: undefined, maxHeight: undefined, paddingVertical: 0, textAlignVertical: undefined }]}>
                {s.text}
              </Text>
            ))}
      </TextInput>
      {suggestions.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
          {suggestions.map((n) => (
            <CapsPill key={n} label={n} accessibilityLabel={`Add ${n}`} onPress={() => pick(n)} />
          ))}
        </ScrollView>
      ) : null}
      {preview.entries > 0 || preview.lines > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, paddingTop: 6, paddingBottom: 12 }}>
          <Label tone="ink">{`${preview.lines} ${preview.lines === 1 ? 'line' : 'lines'} · ${preview.entries} ${preview.entries === 1 ? 'item' : 'items'}`}</Label>
          <Label tone="ink3">{order}</Label>
        </View>
      ) : null}
      <Hair strong style={{ marginHorizontal: -20 }} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
        {preview.groups.map((g) => (
          <PreviewGroupView
            key={g.aisle}
            group={g}
            choices={choices}
            setChoice={(k, v) => setChoices((c) => ({ ...c, [k]: v }))}
            aisles={loaded.aisleOrder.filter((a) => a !== 'other').map((a) => ({ aisle: a, label: aisleLabel(a, loaded.labels) }))}
            onAisle={(name, aisle) => void setAisleFor(name, aisle)}
          />
        ))}
        {preview.skipped.length > 0 ? (
          <Body size="secondary" tone="warn" style={{ paddingTop: 12 }}>
            {`Skipped: ${preview.skipped.join(', ')}`}
          </Body>
        ) : null}
      </ScrollView>
    </Screen>
  )
}

function PreviewGroupView({
  group,
  choices,
  setChoice,
  aisles,
  onAisle,
}: {
  group: ReturnType<typeof previewEntries>['groups'][number]
  choices: Record<string, CombineMode>
  setChoice: (key: string, v: CombineMode) => void
  aisles: Array<{ aisle: string; label: string }>
  onAisle: (name: string, aisle: string) => void
}) {
  const { palette } = useTheme()
  const [picking, setPicking] = useState<string | null>(null)
  return (
    <View style={{ flexDirection: 'row', paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: palette.hair2 }}>
      <View style={{ width: 118, paddingTop: 5, paddingRight: 8 }}>
        <Label tone="ink3">{group.label}</Label>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {group.entries.map((e) => {
          const key = canonicalKey(e.name)
          const inline = e.status === 'change'
          return (
            <View key={e.index} style={{ paddingVertical: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flexShrink: 1 }}>
                  <Body>{e.name}</Body>
                  {inline && e.amount ? <Body size="secondary" tone="ink2">{` ${e.amount}`}</Body> : null}
                </Text>
                {!inline && e.amount ? <Body tone="ink2">{e.amount}</Body> : null}
              </View>
              {group.aisle === 'other' && e.status === 'new' ? (
                <LabelButton
                  label={picking === key ? 'Close' : 'Choose aisle'}
                  tone="ink3"
                  align="left"
                  accessibilityLabel={`Choose an aisle for ${e.name}`}
                  onPress={() => setPicking((k) => (k === key ? null : key))}
                />
              ) : null}
              {picking === key ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  {aisles.map((a) => (
                    <CapsPill key={a.aisle} label={a.label} onPress={() => { setPicking(null); onAisle(e.name, a.aisle) }} />
                  ))}
                </View>
              ) : null}
              {e.onList ? (
                <Label tone="ink2" style={{ marginTop: 4 }}>{`Already on the list${e.onList.amount ? ` · ${e.onList.amount}` : ''}`}</Label>
              ) : null}
              {e.choice ? (
                <View style={{ marginTop: 8, marginBottom: 6 }}>
                  <CapsSegmented
                    accessibilityLabel={`${e.name}: make it the larger amount, or add the two`}
                    options={[
                      { value: 'max', label: e.choice.make },
                      { value: 'add', label: e.choice.add },
                    ]}
                    value={choices[key] ?? 'max'}
                    onChange={(v) => setChoice(key, v)}
                  />
                </View>
              ) : null}
            </View>
          )
        })}
      </View>
    </View>
  )
}
