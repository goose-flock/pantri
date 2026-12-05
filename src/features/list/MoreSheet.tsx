// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Sheet, useTheme } from '@goose/ui-native'
import { target } from '@goose/tokens'
import type { Repos } from '../../data/repo'
import { exportList } from '../../service/kitchen'
import { shareFile, shareText } from '../../lib/shareOut'
import { CapsPill } from './ui'

/** MORE, in the order of use: Share this list, Staples, Stores, Join a shared list, Export, Settings. */
export function MoreSheet({ visible, onClose, listId, repos }: { visible: boolean; onClose: () => void; listId: string; repos: Repos }) {
  const router = useRouter()
  const { palette } = useTheme()
  const [exporting, setExporting] = useState(false)
  const go = (href: string) => {
    onClose()
    router.push(href)
  }
  const close = () => {
    setExporting(false)
    onClose()
  }
  const doText = async () => {
    const text = await exportList(repos, listId, 'text')
    close()
    if (text) await shareText(text)
  }
  const doCsv = async () => {
    const csv = await exportList(repos, listId, 'csv')
    const list = await repos.lists.get(listId)
    close()
    if (csv) await shareFile(`${(list?.name ?? 'pantri').replace(/[^\w -]+/g, '').trim() || 'pantri'}.csv`, csv, 'text/csv')
  }
  const rows: Array<{ label: string; onPress: () => void }> = [
    { label: 'Share this list', onPress: () => go(`/share/${listId}`) },
    { label: 'Staples', onPress: () => go('/staples') },
    { label: 'Stores', onPress: () => go('/stores') },
    { label: 'Join a shared list', onPress: () => go('/join') },
    { label: 'Export this list', onPress: () => setExporting((e) => !e) },
    { label: 'Settings', onPress: () => go('/settings') },
  ]
  return (
    <Sheet visible={visible} onClose={close}>
      <Label tone="ink3" style={{ marginBottom: 4 }}>More</Label>
      {rows.map((r) => (
        <View key={r.label}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={r.onPress}
            style={({ pressed }) => ({ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: palette.hair2, backgroundColor: pressed ? palette.hair2 : 'transparent' })}
          >
            <Body strong>{r.label}</Body>
          </Pressable>
          {r.label === 'Export this list' && exporting ? (
            <View style={{ paddingBottom: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 10, minHeight: target.min }}>
                <CapsPill label="Text" onPress={() => void doText()} />
                <CapsPill label="CSV file" onPress={() => void doCsv()} />
              </View>
              <Body size="secondary" tone="ink3">Text pastes back into Pantri as the same list.</Body>
            </View>
          ) : null}
        </View>
      ))}
    </Sheet>
  )
}
