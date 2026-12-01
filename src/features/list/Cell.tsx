// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Pressable, Text, View } from 'react-native'
import { Body, Egg, Label, useTheme } from '@goose/ui-native'
import { tabularNums } from '@goose/tokens'
import type { Item } from '../../data/types'
import type { BlockRow, RowState } from './blocks'
import { amountText, displayName, forText } from './format'
import { SwipeRow } from './SwipeRow'

export interface RowHandlers {
  onTap: (item: Item) => void
  onNotHere: (item: Item) => void
  onHold: (item: Item) => void
  onRemove: (item: Item) => void
}

/** The "for <title>" line may wrap to two lines; the title's date must never be cut off. */
export const FOR_LINES = 2

const UNIT_WORDS: Record<string, string> = { g: 'grams', kg: 'kilograms', l: 'litres', ml: 'millilitres', oz: 'ounces', lb: 'pounds' }

/** "Spinach, 400 grams, Produce, not ticked": one element for TalkBack. */
export function spokenRow(row: BlockRow, aisle: string, by: string | null): string {
  const { item, state } = row
  const amount = item.qty != null ? `${item.qty} ${item.unit ? (UNIT_WORDS[item.unit] ?? item.unit) : ''}`.trim() : ''
  const status = state === 'done' ? 'ticked' : state === 'missing' ? 'not here' : 'not ticked'
  return [displayName(item.name), amount, forText(item.sourceTitle), aisle, status, by ? `${row.state === 'done' ? 'ticked' : 'added'} by ${by}` : ''].filter(Boolean).join(', ')
}

export const accessibilityActionsFor = (state: RowState) => [
  { name: 'activate', label: state === 'done' ? 'Untick' : 'Tick' },
  { name: 'nothere', label: state === 'missing' ? 'Back on the list' : 'Not here' },
  { name: 'edit', label: 'Edit' },
  { name: 'remove', label: 'Remove' },
]

export function runAccessibilityAction(name: string, item: Item, h: RowHandlers): void {
  if (name === 'activate') h.onTap(item)
  else if (name === 'nothere') h.onNotHere(item)
  else if (name === 'edit') h.onHold(item)
  else if (name === 'remove') h.onRemove(item)
}

/** Who the shared-list tag names: whoever ticked a ticked item, else whoever added it; never this phone itself. */
export function byName(item: Item, state: RowState, me: string | null): string | null {
  const who = state === 'done' ? item.checkedBy : item.addedBy
  return who && who !== me ? who : null
}

/**
 * One cell of the Slip grid: a small egg, the name, the amount after it, `· ANA` on a shared list.
 * Ticked: filled egg, struck through. Not here: dashed egg and a NOT HERE label under the name. 44 px at least.
 */
export function SlipCell({ row, aisle, shared, me, last, handlers }: { row: BlockRow; aisle: string; shared: boolean; me: string | null; last: boolean; handlers: RowHandlers }) {
  const { palette } = useTheme()
  const { item, state } = row
  const quiet = state === 'done' || state === 'missing'
  const amount = amountText(item.qty, item.unit)
  const by = shared ? byName(item, state, me) : null
  const forLine = forText(item.sourceTitle)
  return (
    <SwipeRow style={{ flex: 1 }} onNotHere={() => handlers.onNotHere(item)}>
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
          minHeight: 44,
          paddingVertical: 4,
          flexDirection: 'row',
          alignItems: 'center',
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: palette.hair2,
          backgroundColor: pressed ? palette.hair2 : palette.ground,
        })}
      >
        <View style={{ marginRight: 7 }}>
          <Egg state={state === 'done' ? 'done' : state === 'missing' ? 'missing' : 'planned'} size={14} label={null} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[{ flexShrink: 1 }, state === 'done' ? { textDecorationLine: 'line-through' } : null]}>
            <Body tone={quiet ? (state === 'done' ? 'ink3' : 'ink2') : 'ink'}>
              {displayName(item.name)}
            </Body>
            {amount ? (
              <Body size="secondary" tone={state === 'done' ? 'ink3' : 'ink2'} style={{ fontVariant: [...tabularNums] }}>
                {` ${amount}`}
              </Body>
            ) : null}
            {by ? <Label tone="ink3">{`  · ${by}`}</Label> : null}
          </Text>
          {state === 'missing' ? <Label tone="ink3">Not here</Label> : forLine ? <Body size="secondary" tone="ink3" numberOfLines={FOR_LINES}>{forLine}</Body> : null}
        </View>
      </Pressable>
    </SwipeRow>
  )
}
