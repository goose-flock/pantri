// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Body, Figure, Label, Screen, UndoBar, useTheme } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { resolveCurrentList } from '../../data/current'
import type { Stock } from '../../data/types'
import { daysWords, dayOf, PLACE_LABELS, placeFor, reminderLine, type PantryView, type ReminderPrefs } from '../../domain/pantry'
import { loadPantry, amountText, stockToList } from '../../service/pantry'
import { notifyListChanged } from '../../share'
import { AddBar } from '../list/AddBar'
import { displayName } from '../list/format'
import { takeNotice, type Notice } from '../list/notice'
import { CapsPill } from '../list/ui'
import { ReminderSheet } from './ReminderSheet'
import { loadReminderPrefs } from './reminders'
import { PantryTabs } from './ui'

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "6 Dec" from "2026-12-06" */
export const shortDay = (day: string): string => `${+day.slice(8, 10)} ${SHORT_MONTHS[+day.slice(5, 7) - 1]}`

interface Loaded {
  view: PantryView
  listId: string
  listName: string
  prefs: ReminderPrefs
}
interface Line {
  text: string
  token: number
  undo?: () => Promise<void>
}

/**
 * The pantry, one scroll: Use soon (days left), Running low (one tap onto the list), Have (folded by place). The expiry
 * reminder setting sits under Use soon, next to the dates it is about.
 */
export function PantryScreen() {
  const repos = useRepos()
  const router = useRouter()
  const { palette, accentText } = useTheme()
  const [data, setData] = useState<Loaded | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [reminder, setReminder] = useState(false)
  const [line, setLine] = useState<Line | null>(null)
  const token = useRef(0)

  const show = useCallback((text: string, undo?: () => Promise<void>) => {
    token.current += 1
    setLine({ text, undo, token: token.current })
  }, [])

  const load = useCallback(async () => {
    const list = await resolveCurrentList(repos)
    const [view, prefs] = await Promise.all([loadPantry(repos, list.id, dayOf(new Date())), loadReminderPrefs(repos)])
    setData({ view, listId: list.id, listName: list.name, prefs })
  }, [repos])

  useFocusEffect(
    useCallback(() => {
      let live = true
      void load().then(() => {
        if (!live) return
        const n: Notice | null = takeNotice()
        if (n) show(n.text, n.undo ? async () => { await n.undo?.(); await load() } : undefined)
      })
      return () => {
        live = false
      }
    }, [load, show]),
  )

  const addToList = async (s: Stock) => {
    if (!data) return
    const r = await stockToList(repos, data.listId, s.id)
    if (!r) return
    notifyListChanged(data.listId)
    // a line that was already on the list only grew: Undo would delete the person's own line, so there is none
    if (r.added)
      show(`${displayName(s.name)} added to ${data.listName}`, async () => {
        await repos.items.remove(r.item.id)
        notifyListChanged(data.listId)
        await load()
      })
    await load()
  }

  const edit = (id: string) => router.push(`/stock/${id}`)
  const view = data?.view
  const nothing = !!view && view.useSoon.length === 0 && view.low.length === 0 && view.have.length === 0
  const section = (title: string, count: number, first?: boolean) => (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: palette.hair, marginTop: first ? 4 : 20, paddingTop: first ? 0 : 14, paddingBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Label tone="ink2">{title}</Label>
      <Label tone="ink3">{String(count)}</Label>
    </View>
  )
  const row = (s: Stock, sub: string, right: React.ReactNode, key = s.id) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={`${displayName(s.name)}. ${sub}. Edit`}
      onPress={() => edit(s.id)}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: palette.hair2, backgroundColor: pressed ? palette.hair2 : 'transparent' })}
    >
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <Body numberOfLines={1}>{displayName(s.name)}</Body>
        <Body size="secondary" tone="ink2" numberOfLines={1}>{sub}</Body>
      </View>
      {right}
    </Pressable>
  )
  const subFor = (s: Stock, extra?: string) => [PLACE_LABELS[placeFor(s, view?.places)], amountText(s) || null, extra].filter(Boolean).join(' · ')

  return (
    <Screen
      mode="theme"
      footer={
        <View>
          {line ? (
            line.undo ? (
              <UndoBar label={line.text} token={line.token} onUndo={() => { void line.undo?.(); setLine(null) }} onExpire={() => setLine((l) => (l && l.token === line.token ? null : l))} />
            ) : null
          ) : null}
          <AddBar empty={nothing} label="Add to the pantry" emptyLabel="Add to the pantry" onPress={() => router.push('/stock/new')} />
        </View>
      }
    >
      <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center' }}>
        <PantryTabs on="pantry" />
      </View>
      {view ? (
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: 12, rowGap: 4, paddingTop: 4, paddingBottom: 12 }}>
            <Figure value={String(view.useSoon.length)} unit="Use soon" size="row" />
            {view.inStock > 0 ? <Body size="secondary" tone="ink2" style={{ marginBottom: 6 }}>{`${view.inStock} in stock`}</Body> : null}
          </View>

          {nothing ? (
            <Body tone="ink2" style={{ maxWidth: 320, marginTop: 8 }}>Nothing here yet. What you buy lands here when you finish a shop. Or add things by hand below.</Body>
          ) : null}

          {section('Use soon', view.useSoon.length, true)}
          {view.useSoon.length === 0 && !nothing ? <Body size="secondary" tone="ink2" style={{ paddingVertical: 10 }}>Nothing is close to its date.</Body> : null}
          {view.useSoon.map(({ stock: s, days }) =>
            row(
              s,
              s.bestBefore ? subFor(s, `Best before ${shortDay(s.bestBefore)}`) : subFor(s),
              days != null ? (
                <View accessible accessibilityLabel={`Best before ${daysWords(days)}`} style={{ minWidth: 56, alignItems: 'flex-end' }}>
                  {days > 0 ? <Figure value={String(days)} unit={days === 1 ? 'Day' : 'Days'} size="list" color={accentText} /> : days === 0 ? <Label color={accentText}>Today</Label> : <Label color={palette.warn}>{days === -1 ? 'Yesterday' : `${-days} days ago`}</Label>}
                </View>
              ) : (
                <Label tone="ink3">Use soon</Label>
              ),
            ),
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${reminderLine(data.prefs)}. Change`}
            onPress={() => setReminder(true)}
            style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: view.useSoon.length ? 1 : 0, borderTopColor: palette.hair2 }}
          >
            <Body size="secondary" tone="ink3">{`${reminderLine(data.prefs)} ›`}</Body>
          </Pressable>

          {view.low.length > 0 ? (
            <>
              {section('Running low', view.low.length)}
              {view.low.map(({ stock: s, onList }) =>
                row(
                  s,
                  s.qty != null ? `Need ${amountText(s)}` : 'Low',
                  onList ? (
                    <View accessible accessibilityLabel="On the list" style={{ minHeight: 44, justifyContent: 'center' }}>
                      <Label tone="accent">On list</Label>
                    </View>
                  ) : (
                    <CapsPill label="+ List" accessibilityLabel={`Add ${displayName(s.name)} to the list`} onPress={() => void addToList(s)} />
                  ),
                ),
              )}
            </>
          ) : null}

          {view.have.length > 0 ? (
            <>
              {section('Have', view.have.reduce((n, g) => n + g.items.length, 0))}
              {view.have.map((g) => (
                <View key={g.place}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: !!open[g.place] }}
                    accessibilityLabel={`${g.label}, ${g.items.length === 1 ? "1 item" : `${g.items.length} items`}`}
                    onPress={() => setOpen((o) => ({ ...o, [g.place]: !o[g.place] }))}
                    style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: palette.hair2, backgroundColor: pressed ? palette.hair2 : 'transparent' })}
                  >
                    <Body>{g.label}</Body>
                    <Body tone="ink2">{`${g.items.length} ${open[g.place] ? '⌄' : '›'}`}</Body>
                  </Pressable>
                  {open[g.place]
                    ? g.items.map((s) => row(s, [amountText(s) || null, s.bestBefore ? `Best before ${shortDay(s.bestBefore)}` : null].filter(Boolean).join(' · ') || 'In stock', null))
                    : null}
                </View>
              ))}
            </>
          ) : null}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {data ? (
        <ReminderSheet
          visible={reminder}
          prefs={data.prefs}
          onClose={() => {
            setReminder(false)
            void load()
          }}
        />
      ) : null}
    </Screen>
  )
}
