// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * One saved set: its rows without ticking. Tap a row to edit its amount, hold to remove, an add field at
 * the bottom that reads like the writing view (`parseBulk`). The name is edited in the header. Every change saves at once
 * with `templates.setItems`.
 */
import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Body, Label, Screen } from '@goose/ui-native'
import { CapsPill } from '../list/ui'
import { useRepos } from '../../app/_db'
import type { TemplateItem } from '../../data/types'
import { parseBulk, parseQuantityText } from '../../domain/parse'
import { formatQty } from '../../domain/units'
import { Field, Header, Hairline, ErrorLine, Note, TextAction, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'

interface Line {
  name: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
}

const toLine = (i: TemplateItem): Line => ({ name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle, note: i.note })

export function StaplesSetScreen() {
  const repos = useRepos()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, failed } = useLoad(async () => {
    const t = await repos.templates.get(id)
    return t ? { name: t.name, lines: t.items.map(toLine) } : null
  }, [repos, id])
  if (data === null) {
    return (
      <Screen mode="theme">
        <Header title="Staples set" action={{ label: 'Back', onPress: goBack }} />
        {failed ? <ErrorLine style={{ marginTop: 16 }}>Couldn&apos;t read this set.</ErrorLine> : null}
      </Screen>
    )
  }
  return <SetEditor id={id} initialName={data.name} initialLines={data.lines} />
}

function SetEditor({ id, initialName, initialLines }: { id: string; initialName: string; initialLines: Line[] }) {
  const repos = useRepos()
  const [name, setName] = useState(initialName)
  const [lines, setLines] = useState<Line[]>(initialLines)
  const [editing, setEditing] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [adding, setAdding] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved = useRef(initialName)

  async function write(next: Line[]) {
    setError(null)
    try {
      await repos.templates.setItems(id, next.map((l) => ({ ...l, aisle: l.aisle || undefined })))
      const t = await repos.templates.get(id)
      setLines((t?.items ?? []).map(toLine))
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  async function rename() {
    const n = name.trim()
    if (!n || n === saved.current) return setName(saved.current)
    await repos.templates.update(id, { name: n })
    saved.current = n
  }

  function startEdit(i: number) {
    const l = lines[i]
    setEditing(i)
    setAmount(l.qty != null ? formatQty({ qty: l.qty, unit: l.unit }) : '')
  }

  async function commitAmount() {
    if (editing === null) return
    const i = editing
    setEditing(null)
    const text = amount.trim()
    const parsed = text ? parseQuantityText(text) : null
    const next = lines.map((l, k) => (k === i ? { ...l, qty: parsed?.qty ?? null, unit: parsed?.unit ?? null, note: text && !parsed ? text : l.note } : l))
    await write(next)
  }

  async function addLines() {
    const text = adding.trim()
    if (!text) return
    const parsed = parseBulk(text).items
    if (!parsed.length) return setError("Couldn't read that. Try a name, like milk 2 l.")
    setAdding('')
    await write([...lines, ...parsed.map((p) => ({ name: p.name, qty: p.qty, unit: p.unit, aisle: p.aisle ?? '', note: p.note }))])
  }

  async function removeSet() {
    await repos.templates.remove(id)
    goBack()
  }

  return (
    <Screen mode="theme" scroll>
      <Header title="Staples set" action={{ label: 'Back', onPress: goBack }} />

      <View style={{ marginTop: 8, gap: 8 }}>
        <Label tone="ink2">Name</Label>
        <Field value={name} onChangeText={setName} onBlur={() => void rename()} onSubmitEditing={() => void rename()} accessibilityLabel="Name of the set" returnKeyType="done" />
      </View>

      <View style={{ marginTop: 24 }}>
        {lines.length === 0 ? <Note>Nothing in this set yet. Add things below, like milk 2 l.</Note> : null}
        {lines.map((l, i) => (
          <View key={`${l.name}-${i}`}>
            <Hairline />
            {editing === i ? (
              <View style={{ paddingVertical: 8, gap: 8 }}>
                <Body strong>{l.name}</Body>
                <Field value={amount} onChangeText={setAmount} placeholder="Amount, like 2 l" accessibilityLabel={`Amount of ${l.name}`} autoFocus onSubmitEditing={() => void commitAmount()} onBlur={() => void commitAmount()} returnKeyType="done" />
              </View>
            ) : (
              <Pressable
                onPress={() => startEdit(i)}
                onLongPress={() => void write(lines.filter((_, k) => k !== i))}
                accessibilityRole="button"
                accessibilityLabel={`${l.name}${l.qty != null ? `, ${formatQty({ qty: l.qty, unit: l.unit })}` : ''}. Tap to change the amount.`}
                accessibilityActions={[{ name: 'remove', label: 'Remove' }]}
                onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && void write(lines.filter((_, k) => k !== i))}
                style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Body style={{ flexShrink: 1 }}>{l.name}</Body>
                <Body tone="ink2" size="secondary">{l.qty != null ? formatQty({ qty: l.qty, unit: l.unit }) : ' '}</Body>
              </Pressable>
            )}
          </View>
        ))}
        <Hairline />
        {lines.length ? <Note tone="ink3" style={{ marginTop: 8 }}>Tap a row to change its amount. Hold to remove it.</Note> : null}
      </View>

      <View style={{ marginTop: 20, gap: 8 }}>
        <Label tone="ink2">Add to this set</Label>
        <Field value={adding} onChangeText={setAdding} placeholder="Milk 2 l, eggs, bread" accessibilityLabel="Add to this set" onSubmitEditing={() => void addLines()} returnKeyType="done" />
        {adding.trim() ? <CapsPill label="Add" inverted onPress={() => void addLines()} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>

      <View style={{ marginTop: 32 }}>
        {confirmDelete ? (
          <View style={{ gap: 12 }}>
            <Body>{`Delete ${name || 'this set'}? The things on your lists stay.`}</Body>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <CapsPill label="Cancel" onPress={() => setConfirmDelete(false)} />
              <CapsPill label="Delete" inverted onPress={() => void removeSet()} />
            </View>
          </View>
        ) : (
          <TextAction label="Delete this set" onPress={() => setConfirmDelete(true)} />
        )}
      </View>

      {error ? <ErrorLine style={{ marginTop: 16 }}>{error}</ErrorLine> : null}
      <View style={{ height: 24 }} />
    </Screen>
  )
}
