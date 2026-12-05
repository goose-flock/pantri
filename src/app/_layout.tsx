// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useState } from 'react'
import { useColorScheme } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { AppProvider, Body, Screen, Slab, ThemeProvider, useAppFonts } from '@goose/ui-native'
import { paper } from '@goose/tokens'
import { FlockInbox } from '../features/flock/FlockInbox'
import { useIncomingText } from '../features/incoming/useIncomingText'
import { setPendingText } from '../features/write/pending'
import { refreshReminders } from '../features/pantry/reminders'
import { showRemindersInApp } from '../lib/reminders'
import { DataProvider, bootstrapData, type AppData } from './_db'

// A link straight into the writing view (pantri://write, the share target) still has the List underneath, so Back goes somewhere.
export const unstable_settings = { initialRouteName: 'index' }

void SplashScreen.preventAutoHideAsync().catch(() => {})

/** Text shared from another app: park it for the writing view and open that view for the current list. */
function IncomingText() {
  const router = useRouter()
  useIncomingText((text) => {
    setPendingText(text)
    router.navigate('/write/current')
  })
  return null
}

/**
 * Root: fonts and the database come up behind the splash. Only when both are ready do screens mount, so every screen can
 * call useRepos() and get a repository, never null. A failed boot says so and offers a retry instead of leaving the splash
 * up forever.
 */
export default function Layout() {
  const [fontsLoaded, fontError] = useAppFonts()
  const [data, setData] = useState<AppData | null>(null)
  const [bootError, setBootError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)
  // Behind the screens: black on a dark phone, paper on a light one (walk mode paints its own black).
  const ground = useColorScheme() === 'light' ? paper : '#000'

  useEffect(() => {
    let live = true
    bootstrapData()
      .then((d) => live && setData(d))
      .catch((e) => live && setBootError(e instanceof Error ? e : new Error(String(e))))
    return () => {
      live = false
    }
  }, [attempt])
  const retry = useCallback(() => {
    setBootError(null)
    setAttempt((n) => n + 1)
  }, [])

  // Pantry reminders are re-planned each time the app opens, so they follow what the phone has now.
  useEffect(() => {
    if (!data) return
    showRemindersInApp()
    void refreshReminders(data.repos)
  }, [data])

  // Fonts failing is survivable (system fonts); the database failing is not.
  const ready = (fontsLoaded || fontError !== null) && (data !== null || bootError !== null)
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {})
  }, [ready])
  if (!ready) return null

  if (!data) {
    return (
      <AppProvider app="pantri">
        <StatusBar style="light" />
        <Screen
          mode="black"
          footer={<Slab label="Open Pantri" figure={{ value: 'Try again' }} onPress={retry} />}
        >
          <Body size="title">Pantri couldn&apos;t open its data.</Body>
          <Body tone="ink2" selectable style={{ marginTop: 12 }}>
            {bootError?.message ?? 'Unknown error'}
          </Body>
        </Screen>
      </AppProvider>
    )
  }

  return (
    <AppProvider app="pantri">
      <ThemeProvider mode="theme">
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: ground }}>
          <DataProvider value={data}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: ground } }}>
              <Stack.Screen name="index" />
              {/* Sheets draw their own surface over the list. */}
              <Stack.Screen name="lists" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
              <Stack.Screen name="item/[id]" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
              <Stack.Screen name="item-edit/[id]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="pantry" />
              <Stack.Screen name="stock/[id]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="finish/[listId]" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
              <Stack.Screen name="write/[listId]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="join" options={{ presentation: 'modal' }} />
              <Stack.Screen name="app-icon" />
            </Stack>
            <IncomingText />
            <FlockInbox />
          </DataProvider>
        </GestureHandlerRootView>
      </ThemeProvider>
    </AppProvider>
  )
}
