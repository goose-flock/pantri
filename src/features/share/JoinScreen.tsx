// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Join a shared list: six cells, the current one outlined in ink. It joins when the
 * sixth character is typed: no slab. Scanning a QR code is not built.
 */
import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { Body, Figure, Screen, useTheme } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { LOCAL } from '../../data/keys'
import { joinShare } from '../../share'
import { ShareError } from '../../share/api'
import { normalizeCode } from '../../share/client'
import { messageForError } from '../../share/messages'
import { Header, ErrorLine, Note, TextAction, WhatIsShared, goBack } from '../settings/parts'

export function JoinScreen() {
  const repos = useRepos()
  const { palette } = useTheme()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState<string | null>(null)

  async function join(c: string) {
    if (busy) return
    setBusy(true)
    setError(null)
    setRetry(null)
    try {
      const res = await joinShare(repos, c)
      await repos.local.set(LOCAL.currentList, res.listId)
      router.dismissTo('/')
    } catch (e) {
      if (e instanceof ShareError) {
        setError(messageForError(e, 'join'))
        if (e.kind === 'http' && e.status === 404) setCode('')
        else setRetry(c)
      } else setError("Couldn't join that list. Try again.")
    } finally {
      setBusy(false)
    }
  }

  function change(text: string) {
    const c = normalizeCode(text)
    setCode(c)
    setError(null)
    if (c.length === 6) void join(c)
  }

  return (
    <Screen mode="theme" scroll>
      <Header title="Join a list" action={{ label: 'Close', onPress: goBack }} mark={false} />

      <View style={{ marginTop: 32 }}>
        <Body size="display">Enter the code</Body>
        <Body tone="ink2" style={{ marginTop: 12 }}>Six letters and numbers from the person who shared the list. It joins on the sixth.</Body>
      </View>

      <Pressable onPress={() => input.current?.focus()} accessibilityRole="none" accessible={false} style={{ marginTop: 32 }}>
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityLabel={`Code, ${code.length} of 6 characters`}>
          {Array.from({ length: 6 }, (_, i) => {
            const here = i === Math.min(code.length, 5) && code.length < 6
            return (
              <View
                key={i}
                style={{ flex: 1, height: 64, alignItems: 'center', justifyContent: 'center', borderWidth: here ? 2 : 1, borderColor: here ? palette.ink : palette.hair }}
              >
                {code[i] ? <Figure value={code[i]} size="row" /> : here ? <View style={{ width: 2, height: 36, backgroundColor: palette.ink }} /> : null}
              </View>
            )
          })}
        </View>
        {/* The real field: invisible, over the cells, so a paste and the keyboard's own editing work. */}
        <TextInput
          ref={input}
          value={code}
          onChangeText={change}
          autoFocus
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          editable={!busy}
          accessibilityLabel="Code from the person who shared the list"
          caretHidden
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, color: 'transparent' }}
        />
      </Pressable>

      <View style={{ marginTop: 16, minHeight: 44, gap: 4 }}>
        {busy ? <Note>Joining</Note> : null}
        {error ? <ErrorLine>{error}</ErrorLine> : null}
        {retry ? <TextAction label="Try again" onPress={() => void join(retry)} tone="ink" style={{ alignSelf: 'flex-start' }} /> : null}
      </View>

      <View style={{ marginTop: 24 }}>
        <WhatIsShared />
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  )
}
