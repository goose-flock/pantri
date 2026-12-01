// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The staples sheet over a list: one set at a time (a Segmented when there are several, Usual first), a
 * row with a check for every item, the ones not on the list yet pre-checked, one slab `ADD 7 STAPLES`. Two taps: the pill,
 * the slab.
 */
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { Body, Egg, Label, Sheet, Slab, tick } from '@goose/ui-native'
import { CapsSegmented } from '../list/ui'
import { useRepos } from '../../app/_db'
import { notifyListChanged } from '../../share'
import { deviceName } from '../../share/client'
import { formatQty } from '../../domain/units'
import { Note } from '../settings/parts'
import { useLoad } from '../settings/useLoad'
import { addCount, addStaples, checkedByDefault, loadStapleSets } from './model'

export interface StaplesSheetProps {
  listId: string
  visible: boolean
  onClose(): void
}

export function StaplesSheet({ listId, visible, onClose }: StaplesSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} scroll={false}>
      {/* Mounted only while the sheet is open: every opening reads the list and the sets afresh. */}
      <SheetBody listId={listId} onClose={onClose} />
    </Sheet>
  )
}

function SheetBody({ listId, onClose }: { listId: string; onClose(): void }) {
  const repos = useRepos()
  const { data, failed } = useLoad(() => loadStapleSets(repos, listId), [repos, listId])
  const sets = data ?? []
  const [which, setWhich] = useState<string | null>(null)
  const [edited, setEdited] = useState<{ setId: string; checked: Set<string> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = sets.find((s) => s.id === (which ?? sets[0]?.id)) ?? null
  // The pre-checked lines until the shopper changes one; then their own choice for that set.
  const checked = set ? (edited && edited.setId === set.id ? edited.checked : checkedByDefault(set)) : new Set<string>()

  function pick(id: string) {
    setWhich(id)
    setEdited(null)
  }

  function toggle(key: string) {
    if (!set) return
    tick()
    const n = new Set(checked)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    setEdited({ setId: set.id, checked: n })
  }

  async function add() {
    if (!set || busy) return
    setBusy(true)
    try {
      await addStaples(repos, listId, set, checked, await deviceName(repos))
      notifyListChanged(listId)
      onClose()
    } catch {
      setError("Couldn't add those. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const n = set ? addCount(set, checked) : 0

  return (
    <>
      <Label>Staples</Label>
      {sets.length > 1 ? (
        <View style={{ marginTop: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <CapsSegmented intrinsic options={sets.map((s) => ({ value: s.id, label: s.name }))} value={which ?? sets[0].id} onChange={pick} accessibilityLabel="Staples set" />
          </ScrollView>
        </View>
      ) : null}
      {set ? (
        <ScrollView style={{ maxHeight: 360, marginTop: 8 }} bounces={false}>
          {set.learned ? <Note tone="ink3" style={{ marginTop: 4 }}>Learned from your last shops.</Note> : null}
          {set.lines.map((l) => {
            const on = checked.has(l.key) && !l.onList
            const amount = l.qty != null ? formatQty({ qty: l.qty, unit: l.unit }) : null
            return (
              <Pressable
                key={l.key}
                disabled={l.onList}
                onPress={() => toggle(l.key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: l.onList }}
                accessibilityLabel={`${l.name}${amount ? `, ${amount}` : ''}${l.onList ? ', already on the list' : ''}`}
                style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: l.onList ? 0.55 : 1 }}
              >
                <Egg state={on ? 'done' : 'planned'} size={18} label={null} />
                <Body style={{ flex: 1 }}>
                  {l.name}
                  {amount ? <Body tone="ink2" size="secondary">{`  ${amount}`}</Body> : null}
                </Body>
                {l.onList ? <Label tone="ink3">On the list</Label> : null}
              </Pressable>
            )
          })}
        </ScrollView>
      ) : (
        <Body tone="ink2" style={{ marginTop: 16 }}>{error ?? (failed ? "Couldn't read your staples." : data ? 'No staples yet.' : '')}</Body>
      )}
      {error && set ? <Note tone="warn">{error}</Note> : null}
      <View style={{ marginHorizontal: -20, marginTop: 12 }}>
        {set && n > 0 ? (
          <Slab label={set.name} figure={{ value: `Add ${n} staple${n === 1 ? '' : 's'}` }} onPress={() => void add()} inset={false} />
        ) : (
          <Slab label={set ? 'Nothing new to add' : 'Staples'} figure={{ value: 'Close' }} variant="ghost" onPress={onClose} inset={false} />
        )}
      </View>
    </>
  )
}
