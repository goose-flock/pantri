// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { Body, Chips, Label, Sheet, Switch } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { REMINDER_DAYS, REMINDER_HOURS, hourLabel, type ReminderPrefs } from '../../domain/pantry'
import { askReminderPermission, reminderPermission, type ReminderPermission } from '../../lib/reminders'
import { CapsPill } from '../list/ui'
import { saveReminderPrefs } from './reminders'

const DAY_LABEL = (d: number) => (d === 0 ? 'Same day' : d === 1 ? '1 day' : d === 7 ? '1 week' : `${d} days`)

/** The expiry reminder: on or off, how many days before the best-before date, and at what hour. Local to this phone. */
export function ReminderSheet({ visible, prefs, onClose }: { visible: boolean; prefs: ReminderPrefs; onClose: () => void }) {
  const repos = useRepos()
  const [p, setP] = useState(prefs)
  const [perm, setPerm] = useState<ReminderPermission>('granted')
  useEffect(() => {
    if (!visible) return
    void reminderPermission().then(setPerm)
  }, [visible])

  const change = async (next: ReminderPrefs) => {
    setP(next)
    await saveReminderPrefs(repos, next)
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Label tone="ink3" style={{ marginBottom: 12 }}>Use-soon reminder</Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 56 }}>
        <Body style={{ flex: 1 }}>Remind me before something goes off</Body>
        <Switch value={p.on} onChange={(on) => void change({ ...p, on })} accessibilityLabel="Remind me before something goes off" tone="ink" />
      </View>
      {p.on ? (
        <View style={{ gap: 10, marginTop: 8 }}>
          <Label tone="ink2">Days before the best-before date</Label>
          <Chips
            accessibilityLabel="Days before"
            options={REMINDER_DAYS.map((d) => ({ value: String(d), label: DAY_LABEL(d) }))}
            value={String(p.daysBefore)}
            onChange={(v) => void change({ ...p, daysBefore: Number(v) })}
          />
          <Label tone="ink2" style={{ marginTop: 8 }}>At</Label>
          <Chips
            accessibilityLabel="Time of day"
            options={REMINDER_HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))}
            value={String(p.hour)}
            onChange={(v) => void change({ ...p, hour: Number(v) })}
          />
        </View>
      ) : null}
      {p.on && perm === 'denied' ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <Body size="secondary" tone="warn">Notifications are off for Pantri, so no reminder can show.</Body>
          <CapsPill label="Open phone settings" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}
      {p.on && perm === 'undetermined' ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <Body size="secondary" tone="ink2">Your phone will ask once, when you save the first item with a date.</Body>
          <CapsPill label="Allow notifications now" onPress={() => void askReminderPermission().then(setPerm).then(() => saveReminderPrefs(repos, p))} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}
      <Body size="secondary" tone="ink3" style={{ marginTop: 16 }}>Reminders are made on this phone. Nothing is sent anywhere.</Body>
    </Sheet>
  )
}
