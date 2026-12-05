// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState, type ReactNode } from 'react'
import { Alert, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Chips, Label, Screen, Slab } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import { categorise } from '../../domain/categorise'
import { addDays, dayOf, daysLeft, daysWords, isDay, parseDay, PLACES, PLACE_LABELS, placeOf, type Place } from '../../domain/pantry'
import { STOCK_STATUSES, type StockStatus } from '../../domain/stockPlan'
import { amountText, loadPlaces, removeStock, saveStock } from '../../service/pantry'
import { askReminderPermission, reminderPermission } from '../../lib/reminders'
import { displayName } from '../list/format'
import { setNotice } from '../list/notice'
import { CapsPill } from '../list/ui'
import { useKeyboardInset } from '../list/useKeyboardInset'
import { Field, Header, Hairline } from '../settings/parts'
import { shortDay } from './PantryScreen'
import { loadReminderPrefs, refreshReminders } from './reminders'

const STATUS_LABEL: Record<StockStatus, string> = { have: 'Have', soon: 'Use soon', need: 'Running low' }
const QUICK = [
  { value: '2', label: '2 days' },
  { value: '4', label: '4 days' },
  { value: '7', label: '1 week' },
  { value: '14', label: '2 weeks' },
  { value: '30', label: '1 month' },
] as const

/** Add a pantry item (id "new") or change one: name, amount, state, place, best-before. Remove lives here too. */
export function StockEditScreen({ id }: { id: string }) {
  const repos = useRepos()
  const router = useRouter()
  const kb = useKeyboardInset()
  const isNew = id === 'new'
  const today = dayOf(new Date())
  const [ready, setReady] = useState(isNew)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState<StockStatus>('have')
  const [place, setPlace] = useState<Place | null>(null)
  const [aisle, setAisle] = useState<string | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (isNew) return
    let live = true
    void Promise.all([repos.stock.get(id), loadPlaces(repos)]).then(([s, places]) => {
      if (!live) return
      if (!s) {
        router.back()
        return
      }
      setName(displayName(s.name))
      setAmount(amountText(s))
      setStatus(s.status)
      setAisle(s.aisle)
      setPlace(places[s.id] ?? null)
      setDate(s.bestBefore)
      setTyped(s.bestBefore ? shortDay(s.bestBefore) : '')
      setReady(true)
    })
    return () => {
      live = false
    }
  }, [repos, id, isNew, router])

  // the place shown: the one picked, else where the item's aisle puts it (a new item: where its name would go)
  const guessed = aisle ?? (name.trim() ? (categorise(name).aisle as string) : 'pantry')
  const shownPlace = place ?? placeOf(guessed)

  const pickDate = (d: string | null) => {
    setDate(d)
    setTyped(d ? shortDay(d) : '')
  }
  const onTyped = (t: string) => {
    setTyped(t)
    const d = parseDay(t, today)
    // text that is not a date must not leave the date it used to be: it is shown as wrong and Save waits
    setDate(d)
  }
  const dateBad = typed.trim() !== '' && !isDay(date)

  if (!ready) return <Screen mode="theme" />

  const save = async () => {
    if (busy || !name.trim() || dateBad) return
    setBusy(true)
    setError(null)
    try {
      await saveStock(repos, { name, amount, status, place: place ?? (isNew ? shownPlace : null), bestBefore: date }, isNew ? null : id)
      if (date && (await loadReminderPrefs(repos)).on && (await reminderPermission()) === 'undetermined' && !(await repos.local.get<boolean>(LOCAL.hintReminders, false))) {
        // once: a "Not now" is an answer, not a question to ask again at every dated item
        await repos.local.set(LOCAL.hintReminders, true)
        await offerReminders()
      }
      await refreshReminders(repos)
      router.back()
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error && e.message === 'exists' ? `${displayName(name.trim())} is already in the pantry.` : "Couldn't save that. Try again.")
    }
  }

  /** The first dated item: say why in one sentence, then let the phone ask. */
  const offerReminders = () =>
    new Promise<void>((done) => {
      Alert.alert(
        'Remind you before it goes off?',
        'Pantri can send a reminder before something in your pantry goes off. It is made on this phone; nothing is sent anywhere.',
        [
          { text: 'Not now', style: 'cancel', onPress: () => done() },
          { text: 'Allow', onPress: () => void askReminderPermission().then(() => done()) },
        ],
        { cancelable: true, onDismiss: () => done() },
      )
    })

  const remove = async () => {
    const undo = await removeStock(repos, id)
    if (!undo) return
    const label = displayName(name.trim() || 'Item')
    setNotice({
      text: `${label} removed`,
      undo: async () => {
        await undo()
        await refreshReminders(repos)
      },
    })
    await refreshReminders(repos)
    router.back()
  }

  const dayNote = date && isDay(date) ? `Best before ${shortDay(date)} · ${daysWords(daysLeft(date, today))}` : null

  return (
    <Screen
      mode="theme"
      scroll
      footer={
        <View style={{ marginBottom: kb }}>
          {name.trim() ? <Slab label={isNew ? 'Pantry' : 'Edit'} figure={{ value: isNew ? 'Add' : 'Save' }} onPress={() => void save()} /> : null}
        </View>
      }
    >
      <Header title={isNew ? 'Add to the pantry' : 'Edit pantry item'} action={{ label: 'Cancel', onPress: () => router.back() }} />
      <Labeled label="Name">
        <Field value={name} onChangeText={setName} accessibilityLabel="Name" autoFocus={isNew} autoCapitalize="sentences" />
      </Labeled>
      <Labeled label="Amount">
        <Field value={amount} onChangeText={setAmount} placeholder="Optional, like 500 g" accessibilityLabel="Amount" />
      </Labeled>
      <Labeled label="State">
        <Chips accessibilityLabel="State" options={STOCK_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} value={status} onChange={setStatus} />
      </Labeled>
      <Labeled label="Place">
        <Chips accessibilityLabel="Place" options={PLACES.map((p) => ({ value: p, label: PLACE_LABELS[p] }))} value={shownPlace} onChange={setPlace} />
      </Labeled>
      <Labeled label="Best before">
        <Field value={typed} onChangeText={onTyped} placeholder="Optional, like 6 Dec" accessibilityLabel="Best before date" />
        <View style={{ marginTop: 10 }}>
          <Chips
            accessibilityLabel="Best before in"
            options={QUICK}
            value={date ? (QUICK.find((q) => addDays(today, Number(q.value)) === date)?.value ?? null) : null}
            onChange={(v) => pickDate(addDays(today, Number(v)))}
          />
        </View>
        {dayNote ? <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>{dayNote}</Body> : null}
        {dateBad ? <Body size="secondary" tone="warn" style={{ marginTop: 8 }}>That is not a date. Try 6 Dec or 2026-12-06.</Body> : null}
        {date ? <CapsPill label="No date" onPress={() => pickDate(null)} style={{ alignSelf: 'flex-start', marginTop: 10 }} /> : null}
      </Labeled>
      {error ? <Body size="secondary" tone="warn" style={{ marginTop: 14 }}>{error}</Body> : null}
      {isNew ? null : (
        <>
          <Hairline style={{ marginTop: 24 }} />
          <CapsPill label="Remove" onPress={() => void remove()} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
        </>
      )}
      {/* room to scroll the last field clear of the keyboard and the Add/Save bar that rides above it */}
      <View style={{ height: 24 + kb + (name.trim() ? 100 : 0) }} />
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
