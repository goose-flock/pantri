// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, View } from 'react-native'
import { flockLink } from '@goose/flock-link'
import { drainInbox, shownSender, type InboxOutcome, type ShownSender } from '@goose/flock-link/inbox'
import { Body, Label, Pill, Sheet } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { createPantriInbox, recordDroppedEntry, type ApplyResult } from '../../flock/inbox'
import { notifyListsChanged } from '../list/changed'
import { setNotice } from '../list/notice'

/** "6 added from Recpy · 2 in stock": the line the List shows after an apply (no Undo in this version). */
export function appliedNotice(from: string, r: ApplyResult & { kind: 'applied' }): string | null {
  const n = r.outcome.added.length
  const c = r.outcome.covered.length
  if (r.outcome.duplicate || (n === 0 && c === 0)) return null
  const app = from.charAt(0).toUpperCase() + from.slice(1)
  return `${n} added from ${app}${c > 0 ? ` · ${c} in stock` : ''}`
}

function afterApply(rs: ReadonlyArray<InboxOutcome<ApplyResult>>): void {
  let changed = false
  for (const r of rs) {
    if (r.kind !== 'handled' || r.result.kind !== 'applied') continue
    const text = appliedNotice(r.result.from, r.result)
    if (text) {
      setNotice({ text })
      changed = true
    }
  }
  if (changed) notifyListsChanged()
}

/**
 * Mounted once under the data provider. Takes in what other flock apps stored in Pantri's flock-link queue (drained on mount,
 * on onFlockEvent and when the app comes to the front), and asks the person once before trusting a Recpy Pantri does not know.
 * Renders nothing unless it has to ask. On web there is no inbox: it does nothing.
 */
export function FlockInbox() {
  const repos = useRepos()
  const inbox = useMemo(() => createPantriInbox(repos), [repos])
  const [shown, setShown] = useState<ShownSender | null>(null)
  // drains, Accept and "Not now" run one after another
  const chain = useRef<Promise<void>>(Promise.resolve())
  const enqueue = useCallback((fn: () => Promise<void>) => {
    chain.current = chain.current.then(fn).catch(() => {})
  }, [])

  useEffect(() => {
    let live = true
    // a question left unanswered when the app closed is asked again
    void inbox.held().then((h) => live && setShown(shownSender(h)), () => {})
    const native = flockLink
    if (!native) return () => { live = false }
    const take = () =>
      enqueue(async () => {
        await drainInbox(native, async (entry) => {
          const r = await inbox.receive(entry) // a database error throws: the entry stays
          if (r.kind === 'needs-accept' && live) setShown(shownSender(r.held))
          afterApply([r])
          return 'done'
        }, { onDrop: (e) => recordDroppedEntry(repos, e) })
      })
    take()
    const sub = native.addListener('onFlockEvent', take)
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') take() })
    return () => { live = false; sub.remove(); app.remove() }
  }, [inbox, enqueue])

  // another sender may still be waiting after this one was answered: ask about it next
  const refresh = useCallback(async () => setShown(shownSender(await inbox.held())), [inbox])
  const accept = () => {
    const who = shown
    setShown(null)
    enqueue(async () => {
      afterApply(await inbox.accept(who))
      await refresh()
    })
  }
  const notNow = () => {
    const who = shown
    setShown(null)
    enqueue(async () => {
      await inbox.decline(who)
      await refresh()
    })
  }
  return (
    <Sheet scroll={false} visible={shown !== null} onClose={notNow}>
      <Label>From Recpy</Label>
      <Body size="title" style={{ marginTop: 10 }}>Accept lists from this Recpy?</Body>
      <Body size="secondary" tone="ink2" style={{ marginTop: 10 }}>
        This Recpy was not installed from the Play Store, so Pantri cannot tell it from another app signed the same way. Accept it
        once and the lists it sends land on your list. Nothing leaves your phone.
      </Body>
      {shown ? (
        <Body size="secondary" tone="ink3" style={{ marginTop: 10 }}>
          Certificate {shown.certSha256.slice(0, 8)}…{shown.certSha256.slice(-4)}
        </Body>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
        <Pill inverted height={56} label="Accept" onPress={accept} />
        <Pill height={56} label="Not now" onPress={notNow} />
      </View>
    </Sheet>
  )
}
