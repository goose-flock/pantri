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
import { Header, Hairline, ErrorLine, goBack } from '../settings/parts'
import { useLoad } from '../settings/useLoad'
import { StaplesSheet } from './StaplesSheet'
import { usualSet, type StapleSet } from './model'

interface Loaded {
  list: List
  usual: StapleSet | null
  saved: Array<Template & { count: number }>
  openCount: number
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
    return { list, usual, saved, openCount }
  }, [repos])
  const [showUsual, setShowUsual] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function saveList() {
    if (!data) return
    setError(null)
    try {
      const t = await saveListAsTemplate(repos, data.list.id, data.list.name, { includeChecked: false })
      setMessage(`Saved "${t.name}" as staples.`)
      reload()
    } catch {
      setError("Couldn't save that. Try again.")
    }
  }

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

  async function newSet() {
    try {
      const names = new Set((await repos.templates.all()).map((t) => t.name))
      let name = 'Staples'
      for (let i = 2; names.has(name); i++) name = `Staples ${i}`
      const t = await repos.templates.create({ name })
      router.push({ pathname: '/staples/[id]', params: { id: t.id } })
    } catch {
      setError("Couldn't make a new set. Try again.")
    }
  }

  const empty = data && !data.usual && data.saved.length === 0

  return (
    <Screen mode="theme" scroll footer={<Slab label="Staples" figure={{ value: 'New staples' }} variant="ghost" onPress={() => void newSet()} />}>
      <Header title="Staples" action={{ label: 'Close', onPress: goBack }} />

      {data ? (
        <View style={{ marginTop: 8, gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {data.usual || data.saved.length ? <CapsPill label={`Add to ${data.list.name}`} inverted onPress={() => setSheet(true)} /> : null}
            {data.openCount > 0 ? <CapsPill label="Save this list as staples" onPress={() => void saveList()} /> : null}
          </View>
          {message ? <Body size="secondary" tone="ink2" accessibilityLiveRegion="polite">{message}</Body> : null}
        </View>
      ) : null}

      {empty ? (
        <Body tone="ink2" style={{ marginTop: 24 }}>
          Staples are the things you buy every week. After two shops Pantri suggests them; you can also save a list as staples.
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
