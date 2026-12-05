// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** MORE → Staples: the learned Usual set, the saved sets, and a way to save the list as staples. */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Body, Label, Screen, Slab, useTheme } from '@goose/ui-native'
import { CapsPill } from '../list/ui'
import { useRepos } from '../../app/_db'
import { resolveCurrentList } from '../../data/current'
import type { List, Template } from '../../data/types'
import { saveListAsTemplate } from '../../service/kitchen'
import { formatQty } from '../../domain/units'
import { Field, Header, Hairline, ErrorLine, TextAction, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'
import { StaplesSheet } from './StaplesSheet'
import { loadStapleSets, usualSet, type StapleSet } from './model'

interface Loaded {
  list: List
  usual: StapleSet | null
  saved: Array<Template & { count: number }>
  openCount: number
  /** some set has a line that is not on the list yet: only then is there anything to add */
  addable: boolean
}

export function StaplesScreen() {
  const repos = useRepos()
  const { palette } = useTheme()
  const { data, failed, reload } = useLoad<Loaded>(async () => {
    const list = await resolveCurrentList(repos)
    const usual = await usualSet(repos, list.id)
    const saved = await Promise.all(
      (await repos.templates.all()).map(async (t) => ({ ...t, count: (await repos.templates.get(t.id))?.items.length ?? 0 })),
    )
    const openCount = (await repos.items.forList(list.id, { includeChecked: false })).length
    const addable = (await loadStapleSets(repos, list.id)).some((x) => x.lines.some((l) => !l.onList))
    return { list, usual, saved, openCount, addable }
  }, [repos])
  const [showUsual, setShowUsual] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [creating, setCreating] = useState(false)
  const [naming, setNaming] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function saveUsual() {
    if (!data?.usual) return
    try {
      const t = await repos.templates.create({
        name: 'Usual',
        items: data.usual.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, aisle: l.aisle })),
      })
      setMessage('Saved "Usual" as staples.')
      reload()
      router.push({ pathname: '/staples/[id]', params: { id: t.id } })
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

  async function newSet(fromList: boolean) {
    if (!data) return
    setError(null)
    try {
      const names = new Set((await repos.templates.all()).map((t) => t.name))
      let name = naming.trim()
      if (!name) {
        name = 'Staples'
        for (let i = 2; names.has(name); i++) name = `Staples ${i}`
      }
      const t = fromList
        ? await saveListAsTemplate(repos, data.list.id, name, { includeChecked: false })
        : await repos.templates.create({ name })
      setCreating(false)
      setNaming('')
      reload()
      router.push({ pathname: '/staples/[id]', params: { id: t.id } })
    } catch {
      setError("Couldn't make the staples. Try again.")
    }
  }

  const empty = data && !data.usual && data.saved.length === 0

  return (
    <Screen mode="theme" scroll footer={creating ? undefined : <Slab label="Staples" figure={{ value: 'New staples' }} onPress={() => setCreating(true)} />}>
      <Header title="Staples" action={{ label: 'Close', onPress: goBack }} />

      {data ? (
        <View style={{ marginTop: 8, gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {data.addable ? <CapsPill label={`Add to ${data.list.name}`} inverted onPress={() => setSheet(true)} /> : null}
          </View>
          {creating ? (
            <View style={{ gap: 12 }}>
              <Field value={naming} onChangeText={setNaming} placeholder="Name, like Weekly" accessibilityLabel="Name of the staples" autoFocus returnKeyType="done" onSubmitEditing={() => void newSet(false)} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                <CapsPill label="Start empty" inverted onPress={() => void newSet(false)} />
                {data.openCount > 0 ? <CapsPill label={`From ${data.list.name}`} onPress={() => void newSet(true)} /> : null}
                <TextAction label="Cancel" onPress={() => { setCreating(false); setNaming('') }} />
              </View>
            </View>
          ) : null}
          {message ? <Body size="secondary" tone="ink2" accessibilityLiveRegion="polite">{message}</Body> : null}
        </View>
      ) : null}

      {empty ? (
        <Body tone="ink2" style={{ marginTop: 24 }}>
          Staples are the things you buy every week. After two shops Pantri suggests them; you can also start a set from your list.
        </Body>
      ) : null}

      {data?.usual ? (
        <View style={{ marginTop: 24 }}>
          <Hairline />
          <Pressable
            onPress={() => setShowUsual((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showUsual }}
            accessibilityLabel={`Usual, ${data.usual.lines.length} items, learned from your shops`}
            style={{ minHeight: 64, justifyContent: 'center', paddingVertical: 8 }}
          >
            <Label>Usual</Label>
            <Body tone="ink2" size="secondary" style={{ marginTop: 4 }}>{`${data.usual.lines.length} items · learned from your shops`}</Body>
          </Pressable>
          {showUsual ? (
            <View style={{ paddingBottom: 12, gap: 6 }}>
              {data.usual.lines.map((l) => (
                <Body key={l.key}>
                  {l.name}
                  {l.qty != null ? <Body size="secondary" tone="ink2">{`  ${formatQty({ qty: l.qty, unit: l.unit })}`}</Body> : null}
                </Body>
              ))}
              <CapsPill label="Save as staples" onPress={() => void saveUsual()} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
            </View>
          ) : null}
        </View>
      ) : null}

      {data && data.saved.length ? (
        <View style={{ marginTop: data.usual ? 0 : 24 }}>
          {data.saved.map((t) => (
            <View key={t.id}>
              <Hairline />
              <Pressable
                onPress={() => router.push({ pathname: '/staples/[id]', params: { id: t.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${t.name}, ${t.count} items`}
                style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Body size="body" strong style={{ flexShrink: 1 }}>{t.name}</Body>
                <Label tone="ink3">{`${t.count} ${t.count === 1 ? 'item' : 'items'}`}</Label>
              </Pressable>
            </View>
          ))}
          <View style={{ height: 1, backgroundColor: palette.hair }} />
        </View>
      ) : null}

      {error || failed ? <ErrorLine style={{ marginTop: 16 }}>{error ?? "Couldn't read your staples."}</ErrorLine> : null}
      {data ? <StaplesSheet listId={data.list.id} visible={sheet} onClose={() => { setSheet(false); reload() }} /> : null}
    </Screen>
  )
}
