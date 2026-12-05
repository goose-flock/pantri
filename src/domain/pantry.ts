// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The pantry screen's rules. Pure. They read the stock rows Pantri already keeps (have / soon / need, amount,
 * best-before) and add nothing to them:
 *
 *   Use soon     status "soon", or a best-before date within USE_SOON_DAYS (expired ones first), earliest first
 *   Running low  status "need": out, and wanted on the list
 *   Have         everything else that is in the cupboard, folded by place
 *
 * A stock row has no place of its own. By default the place comes from its aisle (chilled aisles are the fridge, frozen
 * is the freezer, the rest is the cupboard). A place the person picked is kept on this phone only, by stock id
 * (LOCAL.stockPlaces); the synced stock row, and so the item's aisle on the list, is never changed by it.
 * TODO: the place joins the synced stock row in the end-to-end sharing redesign.
 */
import type { Stock } from '../data/types'
import { stockKey } from './stockPlan'

export const USE_SOON_DAYS = 7

export const PLACES = ['fridge', 'freezer', 'cupboard'] as const
export type Place = (typeof PLACES)[number]
export const PLACE_LABELS: Record<Place, string> = { fridge: 'Fridge', freezer: 'Freezer', cupboard: 'Cupboard' }

const FRIDGE_AISLES = new Set(['produce', 'meat_seafood', 'deli', 'dairy_eggs'])
export type PlaceMap = Readonly<Record<string, Place>>

export const isPlace = (v: unknown): v is Place => (PLACES as readonly unknown[]).includes(v)

/** The place of a stock row: the one picked on this phone, else the one its aisle gives. */
export const placeFor = (s: Pick<Stock, 'id' | 'aisle'>, places: PlaceMap = {}): Place => places[s.id] ?? placeOf(s.aisle)

export function placeOf(aisle: string): Place {
  if (aisle === 'frozen') return 'freezer'
  return FRIDGE_AISLES.has(aisle) ? 'fridge' : 'cupboard'
}

// ── days ────────────────────────────────────────────────────────────────────

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const two = (n: number) => String(n).padStart(2, '0')
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Today's date in the phone's own time zone, "YYYY-MM-DD". */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`

const utc = (day: string): number => {
  const m = DAY.exec(day)
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN
}

export function isDay(s: string | null | undefined): s is string {
  if (!s) return false
  const m = DAY.exec(s)
  if (!m) return false
  const t = utc(s)
  // the date must come back as typed: month 13 or day 31 of a short month would roll over into the next one
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}

export function addDays(day: string, n: number): string {
  return new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10)
}

/** Whole days from `today` to `day`: 0 = today, negative = already past. */
export function daysLeft(day: string, today: string): number {
  return Math.round((utc(day) - utc(today)) / 86_400_000)
}

/**
 * A best-before date as a person types it: "2026-12-06", "6 Dec", "6 dec 2027", "6/12", "6.12.2027" (day first).
 * No year means the next time that day comes round, except a day in the last 30 days: that is food already past
 * its date ("4 Dec" typed on the 5th is yesterday, not next year). null when it is not a date.
 */
export function parseDay(raw: string, today: string): string | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!t) return null
  if (DAY.test(t)) return isDay(t) ? t : null
  const ty = +today.slice(0, 4)
  let d: number, m: number, y: number | null
  const num = /^(\d{1,2})[./ -](\d{1,2})(?:[./ -](\d{2}|\d{4}))?$/.exec(t)
  const word = /^(\d{1,2}) ?([a-z]{3,9})\.?(?: (\d{2}|\d{4}))?$/.exec(t)
  if (num) {
    d = +num[1]
    m = +num[2]
    y = num[3] ? +num[3] : null
  } else if (word) {
    const i = MONTHS.indexOf(word[2].slice(0, 3))
    if (i < 0) return null
    d = +word[1]
    m = i + 1
    y = word[3] ? +word[3] : null
  } else return null
  if (y != null && y < 100) y += 2000
  const make = (yy: number) => `${yy}-${two(m)}-${two(d)}`
  if (y != null) return isDay(make(y)) ? make(y) : null
  // the first year, from last year on, that puts the day no earlier than 30 days ago (early January: "30 Dec" was
  // last month; 29 Feb waits for the next leap year)
  const from = addDays(today, -30)
  for (let yy = ty - 1; yy <= ty + 8; yy++) {
    const c = make(yy)
    if (isDay(c) && c >= from) return c
  }
  return null
}

// ── the screen ──────────────────────────────────────────────────────────────

export interface SoonRow {
  stock: Stock
  /** days to the best-before date (negative = past); null when there is no date */
  days: number | null
}
export interface LowRow {
  stock: Stock
  /** already an open line on the list */
  onList: boolean
}
export interface HaveGroup {
  place: Place
  label: string
  items: Stock[]
}
export interface PantryView {
  useSoon: SoonRow[]
  low: LowRow[]
  have: HaveGroup[]
  /** use soon + have */
  inStock: number
  /** the places picked on this phone, by stock id */
  places: PlaceMap
}

const byName = (a: Stock, b: Stock) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/** True when the row belongs under Use soon. */
export function isUseSoon(s: Stock, today: string): boolean {
  if (s.status === 'need') return false
  if (s.status === 'soon') return true
  return isDay(s.bestBefore) && daysLeft(s.bestBefore, today) <= USE_SOON_DAYS
}

/**
 * Sorts the stock into the three parts. `places` is the phone's own picks. `onList` holds the stockKey of every open line on the shopping list.
 * Use soon runs earliest date first (expired on top), then rows marked "use soon" with no date, by name.
 */
export function buildPantry(stock: readonly Stock[], onList: ReadonlySet<string>, today: string, places: PlaceMap = {}): PantryView {
  const useSoon: SoonRow[] = []
  const low: LowRow[] = []
  const rest: Stock[] = []
  for (const s of stock) {
    if (s.status === 'need') low.push({ stock: s, onList: onList.has(stockKey(s.name)) })
    else if (isUseSoon(s, today)) useSoon.push({ stock: s, days: isDay(s.bestBefore) ? daysLeft(s.bestBefore, today) : null })
    else rest.push(s)
  }
  useSoon.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || byName(a.stock, b.stock))
  low.sort((a, b) => byName(a.stock, b.stock))
  const have: HaveGroup[] = PLACES.map((place) => ({
    place,
    label: PLACE_LABELS[place],
    items: rest.filter((s) => placeFor(s, places) === place).sort(byName),
  })).filter((g) => g.items.length > 0)
  return { useSoon, low, have, inStock: useSoon.length + rest.length, places }
}

/** "Today", "Tomorrow", "3 days", "2 days ago": the days-left figure in words, for screen readers and small print. */
export function daysWords(days: number): string {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  return days > 0 ? `in ${days} days` : `${-days} days ago`
}

// ── reminders ───────────────────────────────────────────────────────────────

export interface ReminderPrefs {
  on: boolean
  /** days before the best-before date */
  daysBefore: number
  /** hour of the day, 0 to 23 */
  hour: number
}
export const DEFAULT_REMINDERS: ReminderPrefs = { on: true, daysBefore: 2, hour: 18 }
export const REMINDER_DAYS = [0, 1, 2, 3, 7] as const
export const REMINDER_HOURS = [8, 12, 18, 20] as const
export const MAX_REMINDERS = 40

export function toReminderPrefs(v: unknown): ReminderPrefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const days = typeof o.daysBefore === 'number' && o.daysBefore >= 0 && o.daysBefore <= 30 ? Math.round(o.daysBefore) : DEFAULT_REMINDERS.daysBefore
  const hour = typeof o.hour === 'number' && o.hour >= 0 && o.hour <= 23 ? Math.round(o.hour) : DEFAULT_REMINDERS.hour
  return { on: typeof o.on === 'boolean' ? o.on : DEFAULT_REMINDERS.on, daysBefore: days, hour }
}

export const hourLabel = (h: number): string => `${two(h)}:00`

/** "Reminder 2 days before, at 18:00" */
export function reminderLine(p: ReminderPrefs): string {
  if (!p.on) return 'Reminders are off'
  const when = p.daysBefore === 0 ? 'On the day' : p.daysBefore === 1 ? '1 day before' : `${p.daysBefore} days before`
  return `Reminder ${p.daysBefore === 0 ? 'on the day' : when}, at ${hourLabel(p.hour)}`
}

export interface PlannedReminder {
  /** when to fire, epoch ms (the phone's local time) */
  at: number
  title: string
  body: string
}

/**
 * One reminder per best-before date: the names that run out that day, fired `daysBefore` days earlier at `hour`.
 * Only rows still in the cupboard (have, soon) with a date; nothing in the past; the nearest MAX_REMINDERS.
 */
export function planReminders(stock: readonly Stock[], prefs: ReminderPrefs, now: Date): PlannedReminder[] {
  if (!prefs.on) return []
  const byDate = new Map<string, string[]>()
  for (const s of stock) {
    if (s.status === 'need' || !isDay(s.bestBefore)) continue
    byDate.set(s.bestBefore, [...(byDate.get(s.bestBefore) ?? []), s.name])
  }
  const out: PlannedReminder[] = []
  for (const [day, names] of [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const fire = addDays(day, -prefs.daysBefore)
    const [y, m, d] = fire.split('-').map(Number)
    const at = new Date(y, m - 1, d, prefs.hour, 0, 0, 0).getTime()
    if (at <= now.getTime()) continue
    const list = names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    const shown = list.slice(0, 3).map((n) => n.charAt(0).toUpperCase() + n.slice(1))
    const more = list.length - shown.length
    const when = prefs.daysBefore === 0 ? 'today' : prefs.daysBefore === 1 ? 'tomorrow' : `in ${prefs.daysBefore} days`
    out.push({
      at,
      title: 'Use soon',
      body: `${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}: best before ${when}.`,
    })
    if (out.length >= MAX_REMINDERS) break
  }
  return out
}
