// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Settings. No slab: every control saves at once. */
import { useCallback, useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import Constants from 'expo-constants'
import { router, useFocusEffect } from 'expo-router'
import { getIcon, isIconSwitchingSupported } from '@goose/app-icons'
import type { Look } from '@goose/tokens'
import { Body, FlockAbout, Label, Screen, Switch, setHapticsEnabled, useTheme } from '@goose/ui-native'
import { CapsPill, CapsSegmented } from '../list/ui'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import { leaveShare } from '../../share'
import { refreshReminders } from '../pantry/reminders'
import { iconLabel } from './iconSets'
import { Field, Header, Hairline, ErrorLine, Note, goBack } from './parts'
import { useLoad } from './useLoad'
import { NAME_MAX, confirmMatches, deleteEverything, saveDeviceName, DELETE_PHRASE } from './store'
import { LOOK_OPTIONS, loadLook, saveLook } from './look'
import { applyLook } from './theme'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 28 }}>
      <Hairline />
      <Label tone="ink2" style={{ marginTop: 16 }}>{title}</Label>
      <View style={{ marginTop: 12, gap: 12 }}>{children}</View>
    </View>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange(v: boolean): void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
      <Label style={{ flex: 1 }}>{label}</Label>
      <Switch value={value} onChange={onChange} accessibilityLabel={label} tone="ink" />
    </View>
  )
}

/** One tappable row: what it is, what it is now, and a chevron. */
function LinkRow({ title, value, onPress }: { title: string; value: string; onPress(): void }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${value}`}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: pressed ? palette.hair2 : 'transparent' })}
    >
      <Label>{title}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Body size="secondary" tone="ink2">{value}</Body>
        <Body size="secondary" tone="ink3">›</Body>
      </View>
    </Pressable>
  )
}

interface Loaded {
  name: string
  haptics: boolean
  awake: boolean
  look: Look
}

export function SettingsScreen() {
  const repos = useRepos()
  const { data, failed } = useLoad<Loaded>(
    async () => ({
      name: await repos.local.get<string>(LOCAL.deviceName, ''),
      haptics: await repos.local.get<boolean>(LOCAL.haptics, true),
      awake: await repos.local.get<boolean>(LOCAL.keepAwake, true),
      look: await loadLook(repos),
    }),
    [repos],
  )
  if (!data) {
    return (
      <Screen mode="theme">
        <Header title="Settings" action={{ label: 'Close', onPress: goBack }} />
        {failed ? <ErrorLine style={{ marginTop: 16 }}>Couldn&apos;t read your settings.</ErrorLine> : null}
      </Screen>
    )
  }
  return <SettingsForm initial={data} />
}

function SettingsForm({ initial }: { initial: Loaded }) {
  const repos = useRepos()
  const [name, setName] = useState(initial.name)
  const [haptics, setHaptics] = useState(initial.haptics)
  const [awake, setAwake] = useState(initial.awake)
  const [look, setLook] = useState<Look>(initial.look)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [icon, setIconId] = useState<string>(() => getIcon())
  useFocusEffect(useCallback(() => setIconId(getIcon()), []))

  async function saveName() {
    setName(await saveDeviceName(repos, name))
  }

  async function toggleHaptics(v: boolean) {
    setHaptics(v)
    setHapticsEnabled(v)
    await repos.local.set(LOCAL.haptics, v)
  }

  async function toggleAwake(v: boolean) {
    setAwake(v)
    await repos.local.set(LOCAL.keepAwake, v)
  }

  async function chooseLook(v: Look) {
    setLook(v)
    applyLook(v)
    await saveLook(repos, v)
  }

  async function wipe() {
    if (busy || !confirmMatches(typed)) return
    setBusy(true)
    setError(null)
    try {
      await deleteEverything(repos, (id) => leaveShare(repos, id))
      await refreshReminders(repos) // the pantry is gone: so are its reminders
      setHapticsEnabled(true)
      setLook('black')
      applyLook('black') // the wipe took the Look setting with it
      setTyped('')
      setConfirming(false)
      router.dismissTo('/')
    } catch {
      setError("Couldn't delete everything. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const version = Constants.expoConfig?.version ?? '2.0.0'

  return (
    <Screen mode="theme" scroll>
      <Header title="Settings" action={{ label: 'Close', onPress: goBack }} />

      <View style={{ marginTop: 8, gap: 8 }}>
        <Label tone="ink2">Your name on shared lists</Label>
        <Field value={name} onChangeText={(t) => setName(t.slice(0, NAME_MAX))} onBlur={() => void saveName()} onSubmitEditing={() => void saveName()} placeholder="Optional" accessibilityLabel="Your name on shared lists" maxLength={NAME_MAX} autoCapitalize="words" returnKeyType="done" />
        <Note>Shown to the other phones on items you add or tick.</Note>
      </View>

      <Section title="While you shop">
        <Toggle label="Haptics" value={haptics} onChange={(v) => void toggleHaptics(v)} />
        <Toggle label="Keep the screen on while shopping" value={awake} onChange={(v) => void toggleAwake(v)} />
      </Section>

      <Section title="Look">
        <CapsSegmented options={LOOK_OPTIONS} value={look} onChange={(v) => void chooseLook(v)} accessibilityLabel="Look" />
        <Note>Walk mode stays black whatever you pick.</Note>
        {isIconSwitchingSupported ? <LinkRow title="App icon" value={iconLabel(icon)} onPress={() => router.push('/app-icon' as never)} /> : null}
      </Section>

      <Section title="Delete everything on this phone">
        {confirming ? (
          <View style={{ gap: 12 }}>
            <Body size="secondary" tone="ink2">
              This leaves every shared list, then erases your lists, stores, staples and settings from this phone. It cannot be undone. Type {DELETE_PHRASE} to confirm.
            </Body>
            <Field value={typed} onChangeText={setTyped} placeholder={DELETE_PHRASE} accessibilityLabel="Type DELETE to confirm" autoCapitalize="characters" />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <CapsPill label="Cancel" onPress={() => { setConfirming(false); setTyped('') }} />
              <CapsPill
                label={busy ? 'Deleting' : 'Delete everything'}
                inverted={confirmMatches(typed)}
                onPress={confirmMatches(typed) && !busy ? () => void wipe() : undefined}
                style={confirmMatches(typed) ? undefined : { opacity: 0.4 }}
              />
            </View>
          </View>
        ) : (
          <CapsPill label="Delete everything" onPress={() => setConfirming(true)} style={{ alignSelf: 'flex-start' }} />
        )}
      </Section>

      <Section title="Your data">
        <Body size="secondary" tone="ink2">
          Pantri keeps your lists on this phone. A shared list also passes through our server while it is shared, in plain text with the names you chose, and is deleted there when the last phone leaves or after 30 days without use.
        </Body>
        <Body size="secondary" tone="ink3">Archivo, by Omnibus-Type, under the SIL Open Font License. Built with open-source software: Expo, React Native and others.</Body>
      </Section>

      {error ? <ErrorLine style={{ marginTop: 16 }}>{error}</ErrorLine> : null}
      <View style={{ marginTop: 28 }}>
        <Hairline />
        <View style={{ marginTop: 16 }}>
          <FlockAbout app="pantri" version={version} hasAccount={false} />
        </View>
      </View>
      <View style={{ height: 32 }} />
    </Screen>
  )
}
