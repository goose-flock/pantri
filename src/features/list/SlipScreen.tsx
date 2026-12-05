// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, ChevronDown, Figure, Label, Mark, Screen, Slab, useTheme } from '@goose/ui-native'
import { ShareStatusLine } from '../share/ShareStatusLine'
import { StaplesSheet } from '../staples/StaplesSheet'
import { StorePickerSheet } from '../stores/StorePickerSheet'
import { ActionBar } from './ActionBar'
import { AddBar } from './AddBar'
import { SlipCell, type RowHandlers } from './Cell'
import { dueLabel } from './format'
import { gridRows } from './grid'
import { MoreSheet } from './MoreSheet'
import { CapsPill, LabelButton } from './ui'
import type { ListController } from './useList'

/**
 * Slip, the home: the whole list on one screen in store order, words in a
 * two-column grid, a small egg as the tap target. Writing and looking; walk mode is the store screen.
 */
export function SlipScreen({ ctl }: { ctl: ListController }) {
  const router = useRouter()
  const { palette } = useTheme()
  const view = ctl.view!
  const list = view.list
  const [more, setMore] = useState(false)
  const [stores, setStores] = useState(false)
  const [staples, setStaples] = useState(false)
  // a sheet opening over a pressed pill swallows the release: a new key clears the grey box
  const [pillKey, setPillKey] = useState(0)
  const empty = ctl.total === 0
  const showSlab = ctl.ticked > 0
  const allTicked = ctl.open === 0 && ctl.ticked > 0
  const slipEmpty = empty && ctl.empty.firstRun

  const handlers: RowHandlers = {
    onTap: (item) => {
      if (!ctl.hints.slip) ctl.markHint('slip')
      void ctl.tap(item)
    },
    onNotHere: (item) => void ctl.notHere(item),
    onHold: (item) => router.push(`/item/${item.id}`),
    onRemove: (item) => void ctl.remove(item),
  }
  const rows = gridRows(ctl.blocks, ctl.columns)
  const due = list.dueAt != null ? dueLabel(list.dueAt) : null
  const sharedLine = ctl.shared || list.shareId != null
  const bar = ctl.bar

  const header = (
    <View>
      {/* Wraps instead of shrinking: with Add shown (something ticked) the three buttons can leave too little room, and the name
          must stay whole, so the buttons drop under it rather than cutting it to "SHOPPING LI…". */}
      <View style={{ minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${list.name}. Your lists`}
          onPress={() => router.push('/lists')}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, maxWidth: '100%' }}
        >
          <Mark size={16} />
          <Label tone="ink" numberOfLines={1} style={{ flexShrink: 1 }}>{list.name}</Label>
          <ChevronDown size={14} color={palette.ink3} />
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginLeft: 'auto' }}>
          {showSlab ? <LabelButton label="Add" tone="ink" accessibilityLabel="Add to the list" onPress={() => router.push(`/write/${list.id}`)} /> : null}
          <LabelButton label="Pantry" tone="ink2" onPress={() => router.push('/pantry')} />
          <LabelButton label="More" tone="ink3" onPress={() => setMore(true)} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: 12, rowGap: 8, paddingTop: 4, paddingBottom: 12, minHeight: slipEmpty ? 0 : 60 }}>
        <Figure value={String(ctl.open)} unit="To get" size={empty ? 'current' : 'row'} />
        {slipEmpty ? null : (
          <CapsPill
            label={list.storeId ? (ctl.storeName ?? 'Store') : 'Pick a store'}
            accessibilityLabel={list.storeId ? `Store, ${ctl.storeName ?? ''}. Change` : 'Pick a store'}
            key={pillKey}
            onPress={() => setStores(true)}
            trailing={<ChevronDown size={16} color={palette.ink} />}
            style={{ marginBottom: 4 }}
          />
        )}
      </View>
      {due || sharedLine ? <View style={{ height: 1, backgroundColor: palette.hair }} /> : null}
      {due || sharedLine ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', minHeight: 32, paddingTop: 6, paddingBottom: 8 }}>
          {due ? <Label tone="ink2">{due}</Label> : null}
          {due && sharedLine ? <Label tone="ink2">{' · '}</Label> : null}
          {sharedLine ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Sharing" onPress={() => router.push(`/share/${list.id}`)} hitSlop={8}>
              <ShareStatusLine listId={list.id} pending={list.shareId != null} />
            </Pressable>
          ) : (
            <ShareStatusLine listId={list.id} pending={list.shareId != null} />
          )}
        </View>
      ) : (
        <ShareStatusLine listId={list.id} pending={list.shareId != null} />
      )}
    </View>
  )

  return (
    <Screen
      mode="theme"
      footer={
        <View>
          <ActionBar bar={bar} onClear={ctl.clearBar} />
          {showSlab ? null : <AddBar empty={empty} onPress={() => router.push(`/write/${list.id}`)} />}
          {showSlab ? (
            <Slab
              label="Finish shop"
              figure={{ value: `${ctl.ticked} of ${ctl.total}` }}
              variant={allTicked ? 'primary' : 'ghost'}
              onPress={() => router.push(`/finish/${list.id}`)}
            />
          ) : null}
        </View>
      }
    >
      {header}
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={ctl.shared ? <RefreshControl refreshing={false} onRefresh={() => void ctl.refresh()} /> : undefined}
      >
        {empty ? (
          <EmptyBlock ctl={ctl} onStaples={() => setStaples(true)} />
        ) : (
          <>
            {!ctl.hints.slip ? (
              <Body size="secondary" tone="ink3" style={{ paddingBottom: 12 }}>
                Tap to tick. Hold an item to edit or move it. Tap the list name for your lists.
              </Body>
            ) : null}
            {rows.map((r, i) =>
              r.kind === 'header' ? (
                <View
                  key={`h${r.aisle}`}
                  style={{ borderTopWidth: 1, borderTopColor: palette.hair, paddingTop: 12, paddingBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}
                >
                  <Label tone="ink2">{r.label}</Label>
                  <Label tone="ink3">{r.done ? 'Done' : String(r.open)}</Label>
                </View>
              ) : (
                <View key={`c${r.aisle}${i}`} style={{ flexDirection: 'row' }}>
                  {r.cells.map((c) => (
                    <SlipCell key={c.item.id} row={c} aisle={ctl.blocks.find((b) => b.aisle === r.aisle)?.label ?? r.aisle} shared={ctl.shared} me={ctl.deviceName} last={r.last} handlers={handlers} />
                  ))}
                  {r.cells.length < ctl.columns ? <View style={{ flex: 1 }} /> : null}
                </View>
              ),
            )}
          </>
        )}
      </ScrollView>
      <MoreSheet visible={more} onClose={() => setMore(false)} listId={list.id} repos={ctl.repos} />
      <StorePickerSheet
        listId={list.id}
        visible={stores}
        onClose={() => {
          setStores(false)
          setPillKey((k) => k + 1)
          void ctl.refresh()
        }}
      />
      <StaplesSheet
        listId={list.id}
        visible={staples}
        onClose={() => {
          setStaples(false)
          void ctl.refresh()
        }}
      />
    </Screen>
  )
}

/** The empty list (04a first run, 04b after use). */
function EmptyBlock({ ctl, onStaples }: { ctl: ListController; onStaples: () => void }) {
  const router = useRouter()
  const { firstRun, staples, offerJoin } = ctl.empty
  if (firstRun) {
    return (
      <View style={{ paddingTop: 12 }}>
        <Body style={{ maxWidth: 320 }}>Write the whole week in one go: paste a list, separate with commas, or dictate. Pantri sorts it by aisle.</Body>
      </View>
    )
  }
  return (
    <View style={{ paddingTop: 8 }}>
      <Body tone="ink2" style={{ maxWidth: 320 }}>Nothing to get. Type, paste or dictate a whole list below.</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
        {staples > 0 ? <CapsPill label={`Add staples · ${staples}`} onPress={onStaples} /> : null}
        {offerJoin ? <CapsPill label="Join a shared list" onPress={() => router.push('/join')} /> : null}
      </View>
    </View>
  )
}
