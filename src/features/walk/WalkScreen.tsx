// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useCallback, useState, type ReactNode } from 'react'
import { BackHandler, Pressable, ScrollView, View } from 'react-native'
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated'
import { useFocusEffect, useRouter } from 'expo-router'
import { Body, Egg, Figure, Label, LiveDot, Screen, Slab, ThemeProvider, useReducedMotion, useTheme } from '@goose/ui-native'
import { duration, tabularNums, target } from '@goose/tokens'
import { useKeepAwakeWhile } from '../../lib/keepAwake'
import { ShareStatusLine } from '../share/ShareStatusLine'
import { ActionBar } from '../list/ActionBar'
import { accessibilityActionsFor, byName, runAccessibilityAction, spokenRow, type RowHandlers } from '../list/Cell'
import type { AisleBlock, BlockRow } from '../list/blocks'
import { amountText, displayName } from '../list/format'
import { SwipeRow } from '../list/SwipeRow'
import { CapsPill, Hair, LabelButton } from '../list/ui'
import type { ListController } from '../list/useList'
import { walkMinutes } from './session'

const pad = (n: number) => String(n).padStart(2, '0')
/** At this font scale the store name drops out of the header. */
const STORE_NAME_MAX_SCALE = 1.15

/**
 * Walk mode, "Walker": always black, one aisle at a time, 64 px rows, the add bar
 * shrunk to + ADD in the header, the thumb zone left to the Undo bar and the Finish slab.
 */
export function WalkScreen({ ctl }: { ctl: ListController }) {
  // Walk mode is always black. The palette is read in the body, above its own <Screen>, so a black provider has to sit
  // above the body or a light phone would paint the aisle rows with the paper palette on the black ground.
  return (
    <ThemeProvider mode="black">
      <WalkBody ctl={ctl} />
    </ThemeProvider>
  )
}

function WalkBody({ ctl }: { ctl: ListController }) {
  const router = useRouter()
  const { palette } = useTheme()
  const reduced = useReducedMotion()
  const wv = ctl.walkView!
  const list = ctl.view!.list
  const [showDone, setShowDone] = useState(false)
  const [showMissing, setShowMissing] = useState(false)

  useKeepAwakeWhile(ctl.keepAwake)
  // Android Back shows the whole list; the session stays
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        ctl.leave()
        return true
      })
      return () => sub.remove()
    }, [ctl]),
  )

  const handlers: RowHandlers = {
    onTap: (item) => {
      if (!ctl.hints.walk) ctl.markHint('walk')
      void ctl.tap(item)
    },
    onNotHere: (item) => void ctl.notHere(item),
    onHold: (item) => router.push(`/item/${item.id}`),
    onRemove: (item) => void ctl.remove(item),
  }

  const minutes = walkMinutes(ctl.walk, ctl.now)
  const aisleHead = (b: { position: number; open: number }) => `${pad(b.position)} of ${pad(wv.total)} · ${b.open} to get`
  const rowKey = (r: BlockRow) => r.item.id

  const renderRows = (b: AisleBlock, ring: boolean): ReactNode[] => {
    let firstOpen = true
    return b.rows.map((r) => {
      const now = ring && r.state === 'open' && firstOpen
      if (r.state === 'open') firstOpen = false
      return (
        <Animated.View key={rowKey(r)} exiting={reduced ? undefined : FadeOut.duration(duration.enter)} layout={reduced ? undefined : LinearTransition.duration(duration.enter)}>
          <WalkRow row={r} ring={now} aisle={b.label} shared={ctl.shared} me={ctl.deviceName} handlers={handlers} />
        </Animated.View>
      )
    })
  }

  const kids: ReactNode[] = []
  let sticky: number | undefined
  if (wv.done.length > 0) {
    kids.push(
      <View key="done">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showDone ? 'Hide the done items' : 'Show the done items'}
          onPress={() => setShowDone((s) => !s)}
          style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: palette.hair2 }}
        >
          <Label tone="ink3">{`Done · ${wv.done.length} ${wv.done.length === 1 ? 'item' : 'items'}`}</Label>
          <Label tone="ink">{showDone ? 'Hide' : 'Show'}</Label>
        </Pressable>
        {showDone
          ? wv.done.map((r) => (
              <WalkRow key={rowKey(r)} row={r} ring={false} aisle={ctl.blocks.find((b) => b.aisle === r.item.aisle)?.label ?? ''} shared={ctl.shared} me={ctl.deviceName} handlers={handlers} />
            ))
          : null}
      </View>,
    )
  }

  if (wv.missing.length > 0) {
    kids.push(
      <View key="missing">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showMissing ? 'Hide the items that were not here' : 'Show the items that were not here'}
          onPress={() => setShowMissing((s) => !s)}
          style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: palette.hair2 }}
        >
          <Label tone="ink3">{`Not here · ${wv.missing.length}`}</Label>
          <Label tone="ink">{showMissing ? 'Hide' : 'Show'}</Label>
        </Pressable>
        {showMissing
          ? wv.missing.map((r) => (
              <WalkRow key={rowKey(r)} row={r} ring={false} aisle={ctl.blocks.find((b) => b.aisle === r.item.aisle)?.label ?? ''} shared={ctl.shared} me={ctl.deviceName} handlers={handlers} />
            ))
          : null}
      </View>,
    )
  }

  if (wv.current) {
    sticky = kids.length
    kids.push(
      <View key="cur-label" style={{ backgroundColor: palette.ground, paddingTop: 18, paddingBottom: 6 }}>
        <Label tone="ink3">{aisleHead(wv.current)}</Label>
      </View>,
    )
    kids.push(
      <Body key="cur-name" size="display" style={{ marginBottom: 12 }}>
        {wv.current.label}
      </Body>,
    )
    kids.push(<View key="cur-rows">{renderRows(wv.current, true)}</View>)
    if (!ctl.hints.walk) {
      kids.push(
        <Body key="hint" size="secondary" tone="ink3" style={{ paddingVertical: 16 }}>
          Tap ticks. Swipe left for Not here.
        </Body>,
      )
    }
  } else {
    kids.push(
      <Body key="all" size="title" tone="ink2" style={{ paddingTop: 32 }}>
        Everything is ticked.
      </Body>,
    )
  }

  if (wv.next) {
    kids.push(
      <View key="next" style={{ paddingTop: 20 }}>
        <Label tone="ink3">{aisleHead(wv.next)}</Label>
        <Body tone="ink2" style={{ marginTop: 4, marginBottom: 8 }}>{wv.next.label}</Body>
        {renderRows(wv.next, false)}
      </View>,
    )
  }
  // the last row of the next aisle already draws a bottom hairline: only the blocks after it add a top one
  let laterIndex = 0
  for (const l of wv.later) {
    const topLine = laterIndex > 0 || !wv.next
    laterIndex += 1
    kids.push(
      <View key={`later-${l.aisle}`} style={{ ...(topLine ? { borderTopWidth: 1, borderTopColor: palette.hair2 } : null), marginTop: 8, paddingTop: 12, paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Label tone="ink3">{`${pad(l.position)} of ${pad(wv.total)} · ${l.open} to get`}</Label>
          <Body tone="ink3" numberOfLines={1} style={{ marginTop: 4 }}>{displayName(l.names.join(', ').toLowerCase())}</Body>
        </View>
        <LabelButton label="Jump" tone="ink" accessibilityLabel={`Jump to ${l.label}`} onPress={() => ctl.jump(l.aisle)} />
      </View>,
    )
  }

  const showStore = !!ctl.storeName && ctl.fontScale < STORE_NAME_MAX_SCALE
  return (
    <Screen
      mode="black"
      footer={
        <View>
          <ActionBar bar={ctl.bar} onClear={ctl.clearBar} />
          <Slab
            label="Finish shop"
            figure={{ value: `${ctl.ticked} of ${ctl.total}` }}
            variant={wv.finishPrimary ? 'primary' : 'ghost'}
            dim={!wv.finishPrimary}
            onPress={() => router.push(`/finish/${list.id}`)}
          />
        </View>
      }
    >
      <ShareStatusLine listId={list.id} hidden />
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show the whole list"
          onPress={ctl.leave}
          style={{ minHeight: target.min, flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}
        >
          <LiveDot label={null} />
          <Figure value={String(minutes)} unit="Min" size="list" />
          {showStore ? <Label tone="ink2" numberOfLines={1} style={{ flexShrink: 1, marginLeft: 6 }}>{ctl.storeName}</Label> : null}
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <LabelButton label="List" tone="ink2" accessibilityLabel="Show the whole list" onPress={ctl.leave} />
          <CapsPill label="+ Add" accessibilityLabel="Add to the list" onPress={() => router.push(`/write/${list.id}`)} />
        </View>
      </View>
      <Hair strong style={{ marginHorizontal: -20 }} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} stickyHeaderIndices={sticky == null ? undefined : [sticky]} keyboardShouldPersistTaps="handled">
        {kids}
      </ScrollView>
    </Screen>
  )
}

/** A 64 px walk row: egg, name, amount at the right; Not here shows the label instead of the amount. */
function WalkRow({ row, ring, aisle, shared, me, handlers }: { row: BlockRow; ring: boolean; aisle: string; shared: boolean; me: string | null; handlers: RowHandlers }) {
  const { palette } = useTheme()
  const { item, state } = row
  const amount = amountText(item.qty, item.unit)
  const by = shared ? byName(item, state, me) : null
  return (
    <SwipeRow onNotHere={() => handlers.onNotHere(item)}>
      <Pressable
        accessible
        accessibilityRole="button"
        accessibilityLabel={spokenRow(row, aisle, by)}
        accessibilityActions={accessibilityActionsFor(state)}
        onAccessibilityAction={(e) => runAccessibilityAction(e.nativeEvent.actionName, item, handlers)}
        onPress={() => handlers.onTap(item)}
        onLongPress={() => handlers.onHold(item)}
        delayLongPress={350}
        style={({ pressed }) => ({
          minHeight: target.cell,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
          borderBottomWidth: 1,
          borderBottomColor: palette.hair2,
          backgroundColor: pressed ? palette.hair2 : palette.ground,
        })}
      >
        <View style={{ width: 28, alignItems: 'center' }}>
          <Egg state={state === 'done' ? 'done' : state === 'missing' ? 'missing' : ring ? 'now' : 'planned'} size={28} color={ring && state === 'open' ? palette.ink : undefined} label={null} />
        </View>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
          <Body tone={state === 'open' ? 'ink' : state === 'done' ? 'ink3' : 'ink2'} style={state === 'done' ? { textDecorationLine: 'line-through' } : undefined}>
            {displayName(item.name)}
          </Body>
          {by ? <Label tone="ink3" style={{ marginLeft: 8 }}>{`· ${by}`}</Label> : null}
        </View>
        {state === 'missing' ? (
          <Label tone="ink3">Not here</Label>
        ) : amount ? (
          <Body tone={state === 'done' ? 'ink3' : 'ink2'} style={{ fontVariant: [...tabularNums] }}>{amount}</Body>
        ) : null}
      </Pressable>
    </SwipeRow>
  )
}
