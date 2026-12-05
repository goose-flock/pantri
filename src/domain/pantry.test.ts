// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Stock } from '../data/types'
import { addDays, buildPantry, daysLeft, isDay, parseDay, placeOf, planReminders, reminderLine, toReminderPrefs, type ReminderPrefs } from './pantry'

const TODAY = '2026-12-05'
let n = 0
const st = (name: string, o: Partial<Stock> = {}): Stock => ({
  id: `s${++n}`, name, normalizedName: name, status: 'have', qty: null, unit: null, aisle: 'pantry', bestBefore: null, updatedAt: 1, ...o,
})

describe('days', () => {
  it('counts whole days, today = 0, past is negative', () => {
    expect(daysLeft('2026-12-06', TODAY)).toBe(1)
    expect(daysLeft('2026-12-05', TODAY)).toBe(0)
    expect(daysLeft('2026-12-03', TODAY)).toBe(-2)
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
  it('reads a typed date, day first, next occurrence when there is no year', () => {
    expect(parseDay('2026-12-06', TODAY)).toBe('2026-12-06')
    expect(parseDay('6 Dec', TODAY)).toBe('2026-12-06')
    expect(parseDay('6 dec 2027', TODAY)).toBe('2027-12-06')
    expect(parseDay('6/12', TODAY)).toBe('2026-12-06')
    expect(parseDay('6.1', TODAY)).toBe('2027-01-06')
    expect(parseDay('2 Dec', TODAY)).toBe('2026-12-02')
    expect(parseDay('4 Nov', TODAY)).toBe('2027-11-04')
    expect(parseDay('31 Feb', TODAY)).toBeNull()
    expect(parseDay('soon', TODAY)).toBeNull()
    expect(parseDay('', TODAY)).toBeNull()
  })
  it('refuses a month or day that would roll over into the next one', () => {
    expect(isDay('2026-13-01')).toBe(false)
    expect(isDay('2026-00-05')).toBe(false)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
    expect(parseDay('1/13', TODAY)).toBeNull()
    expect(parseDay('2026-13-01', TODAY)).toBeNull()
    expect(parseDay('0 Dec', TODAY)).toBeNull()
  })
  it('a day from the last 30 days is the one just gone, also across New Year', () => {
    expect(parseDay('30 Dec', '2027-01-02')).toBe('2026-12-30')
    expect(parseDay('1 Dec', '2027-01-02')).toBe('2027-12-01')
    expect(parseDay('5 Jan', '2027-01-02')).toBe('2027-01-05')
    expect(parseDay('29 Feb', '2027-03-05')).toBe('2028-02-29')
  })
})

describe('place', () => {
  it('comes from the aisle: chilled = fridge, frozen = freezer, the rest = cupboard', () => {
    expect(placeOf('dairy_eggs')).toBe('fridge')
    expect(placeOf('produce')).toBe('fridge')
    expect(placeOf('frozen')).toBe('freezer')
    expect(placeOf('pantry')).toBe('cupboard')
    expect(placeOf('beverages')).toBe('cupboard')
  })
})

describe('buildPantry', () => {
  const stock = [
    st('rice'),
    st('spinach', { aisle: 'produce', bestBefore: '2026-12-07' }),
    st('yoghurt', { aisle: 'dairy_eggs', bestBefore: '2026-12-06' }),
    st('old milk', { aisle: 'dairy_eggs', bestBefore: '2026-12-03' }),
    st('cheddar', { aisle: 'dairy_eggs', bestBefore: '2026-12-30' }),
    st('peas', { aisle: 'frozen' }),
    st('bread', { status: 'soon' }),
    st('eggs', { status: 'need', qty: 6, aisle: 'dairy_eggs' }),
    st('olive oil', { status: 'need' }),
    st('stale need', { status: 'need', bestBefore: '2026-12-04' }),
  ]
  const v = buildPantry(stock, new Set(['egg']), TODAY)

  it('Use soon: dated within a week or marked use soon; expired first, then earliest, undated last', () => {
    expect(v.useSoon.map((r) => [r.stock.name, r.days])).toEqual([['old milk', -2], ['yoghurt', 1], ['spinach', 2], ['bread', null]])
  })
  it('a date far off stays in Have; a running-low row never shows as use soon', () => {
    expect(v.useSoon.some((r) => r.stock.name === 'cheddar')).toBe(false)
    expect(v.useSoon.some((r) => r.stock.name === 'stale need')).toBe(false)
  })
  it('Running low is the "need" rows, by name, with those already on the list marked', () => {
    expect(v.low.map((r) => [r.stock.name, r.onList])).toEqual([['eggs', true], ['olive oil', false], ['stale need', false]])
  })
  it('Have is folded by place in a fixed order, without empty places or use-soon rows', () => {
    expect(v.have.map((g) => [g.label, g.items.map((s) => s.name)])).toEqual([
      ['Fridge', ['cheddar']],
      ['Freezer', ['peas']],
      ['Cupboard', ['rice']],
    ])
    expect(v.inStock).toBe(4 + 3)
  })
})

describe('reminders', () => {
  const prefs: ReminderPrefs = { on: true, daysBefore: 2, hour: 18 }
  const now = new Date(2026, 11, 5, 9, 0)
  const stock = [
    st('yoghurt', { bestBefore: '2026-12-08' }),
    st('spinach', { bestBefore: '2026-12-08' }),
    st('ham', { bestBefore: '2026-12-20' }),
    st('past', { bestBefore: '2026-12-06' }), // reminder time (4 Dec 18:00) is gone
    st('out', { status: 'need', bestBefore: '2026-12-25' }),
    st('undated'),
  ]
  it('one reminder per best-before date, daysBefore earlier at the hour, nothing in the past or for what is out', () => {
    const r = planReminders(stock, prefs, now)
    expect(r.map((x) => new Date(x.at).getTime())).toEqual([new Date(2026, 11, 6, 18, 0).getTime(), new Date(2026, 11, 18, 18, 0).getTime()])
    expect(r[0].body).toBe('Spinach, Yoghurt: best before in 2 days.')
    expect(r[1].body).toBe('Ham: best before in 2 days.')
  })
  it('is empty when off', () => {
    expect(planReminders(stock, { ...prefs, on: false }, now)).toEqual([])
  })
  it('reads the setting with defaults and says it in a line', () => {
    expect(toReminderPrefs(null)).toEqual({ on: true, daysBefore: 2, hour: 18 })
    expect(toReminderPrefs({ on: false, daysBefore: 99, hour: 8 })).toEqual({ on: false, daysBefore: 2, hour: 8 })
    expect(reminderLine(prefs)).toBe('Reminder 2 days before, at 18:00')
    expect(reminderLine({ ...prefs, on: false })).toBe('Reminders are off')
  })
})
