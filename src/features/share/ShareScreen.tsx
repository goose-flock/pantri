// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Share: MORE → Share this list, or a tap on the status line. Not shared: what is shared and the slab
 * `SHARE THIS LIST`. Shared: the code as a figure, who is in, the slab `SEND CODE`, and the pills `NEW CODE` and
 * `STOP SHARING ON THIS PHONE`. MORE, Share, slab, slab: 4 taps to a sent code.
 */
import { useState } from 'react'
import { View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Body, Figure, Label, Screen, Slab } from '@goose/ui-native'
import { CapsPill } from '../list/ui'
import { useRepos } from '../../app/_db'
import { shareText } from '../../lib/shareOut'
import { createShare, leaveShare, rotateCode, useShareSync } from '../../share'
import { ShareError } from '../../share/api'
import { messageForError, statusText } from '../../share/messages'
import { Header, Hairline, ErrorLine, Note, TextAction, WhatIsShared, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'

const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

export function ShareScreen() {
  const repos = useRepos()
  const { listId } = useLocalSearchParams<{ listId: string }>()
  const sync = useShareSync(listId)
  const { data, failed, reload } = useLoad(async () => ({ list: await repos.lists.get(listId), link: await repos.shareLinks.get(listId) }), [repos, listId, sync.rev, sync.status])
  const list = data?.list ?? null
  const link = data?.link ?? null
  const [busy, setBusy] = useState<'share' | 'code' | 'leave' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const load = async () => reload()

  const shared = link?.state === 'ok'
  const dead = link && (link.state === 'unauthorized' || link.state === 'gone')

  async function run<T>(what: 'share' | 'code' | 'leave', fn: () => Promise<T>, action: 'create' | 'code'): Promise<T | undefined> {
    if (busy) return
    setBusy(what)
    setError(null)
    setNote(null)
    try {
      return await fn()
    } catch (e) {
      setError(e instanceof ShareError ? messageForError(e, action) : "Couldn't do that. Try again.")
    } finally {
      setBusy(null)
    }
  }

  const start = () => run('share', async () => {
    await createShare(repos, listId)
    await load()
  }, 'create')

  const send = async () => {
    if (!list || !link) return
    await shareText(`Join my Pantri list "${list.name}" with code ${link.code}.`)
  }

  const newCode = () => run('code', async () => {
    await rotateCode(repos, listId)
    await load()
    setNote('New code. The old one stops working; phones that already joined stay in.')
  }, 'code')

  const stop = async () => {
    if (busy) return
    setBusy('leave')
    try {
      await leaveShare(repos, listId)
      setConfirmLeave(false)
      await load()
    } catch {
      setError("Couldn't do that. Try again.")
    } finally {
      setBusy(null)
    }
  }

  const title = list ? `Share · ${list.name}` : 'Share'
  const status = statusText(sync.status, sync.peers)

  return (
    <Screen
      mode="theme"
      scroll
      footer={
        !list ? undefined : shared ? (
          <Slab label={list.name} figure={{ value: 'Send code' }} onPress={() => void send()} />
        ) : (
          <Slab label={list.name} figure={{ value: busy === 'share' ? 'Sharing' : 'Share this list' }} onPress={() => void start()} />
        )
      }
    >
      <Header title={title} action={{ label: 'Close', onPress: goBack }} />

      {list && shared && link ? (
        <View style={{ marginTop: 24, gap: 16 }}>
          <Label tone="ink2">Code</Label>
          <Figure value={link.code} size="current" fit />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Label>{`${sync.peers || link.peers} ${(sync.peers || link.peers) === 1 ? 'phone' : 'phones'}`}</Label>
            <Label tone={status.error ? 'warn' : 'ink2'}>
              {sync.status === 'synced' && sync.lastSyncAt
                ? `Synced ${clock(sync.lastSyncAt)}`
                : sync.status === 'syncing'
                  ? 'Syncing'
                  : sync.status === 'offline'
                    ? 'Offline'
                    : link.lastSyncAt
                      ? `Synced ${clock(link.lastSyncAt)}`
                      : 'Not synced yet'}
            </Label>
          </View>
          {status.error ? <ErrorLine>{status.text}</ErrorLine> : null}
          <Hairline style={{ marginTop: 8 }} />
          <View style={{ gap: 8 }}>
            <CapsPill label="New code" onPress={() => void newCode()} style={{ alignSelf: 'flex-start' }} />
            <Note>The old code stops working. Phones that already joined stay in.</Note>
          </View>
          <View style={{ gap: 8 }}>
            {confirmLeave ? (
              <>
                <Body>Stop sharing on this phone? The list stays here as a normal list.</Body>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <CapsPill label="Cancel" onPress={() => setConfirmLeave(false)} />
                  <CapsPill label="Stop sharing" inverted onPress={() => void stop()} />
                </View>
              </>
            ) : (
              <CapsPill label="Stop sharing on this phone" onPress={() => setConfirmLeave(true)} style={{ alignSelf: 'flex-start' }} />
            )}
          </View>
          {note ? <Note>{note}</Note> : null}
        </View>
      ) : list ? (
        <View style={{ marginTop: 24, gap: 24 }}>
          {dead ? <ErrorLine>{statusText(link!.state === 'gone' ? 'gone' : 'unauthorized', 0).text}</ErrorLine> : null}
          <Body size="title">Anyone with the code can see and change this list.</Body>
          <Body tone="ink2">On their phone, with no account.</Body>
          <WhatIsShared />
          {dead ? <TextAction label="Dismiss this message" onPress={() => void leaveShare(repos, listId).then(load)} style={{ alignSelf: 'flex-start' }} /> : null}
        </View>
      ) : null}

      {error || failed ? <ErrorLine style={{ marginTop: 16 }}>{error ?? "Couldn't read this list."}</ErrorLine> : null}
      <View style={{ height: 24 }} />
    </Screen>
  )
}
