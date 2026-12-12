/**
 * Hasu's settings (T34): what the Settings window changes. Stored by the Mac shell as
 * `hasu.settings` (src-tauri/src/settings.rs reads the same JSON). Everything here can also be
 * said in chat; the window is a second way in, not the only one.
 */

import { DEFAULT_HABITS } from './habits'
import type { DayPlan, HabitDef, NoticeKind, Notices, State } from './types'

export type Theme = 'system' | 'dark' | 'light'
export type KeyAction = 'open' | 'pause' | 'noticeDo' | 'noticeBack'
/** A shortcut as the shell registers it, e.g. `Control+Alt+KeyP`; null for none. */
export type Keys = Record<KeyAction, string | null>

export type Settings = {
  /** Start Hasu when you log in to this Mac. */
  login: boolean
  /** Sounds for your own actions. The panel's state keeps it; this mirrors it. */
  sound: boolean
  theme: Theme
  keys: Keys
  /** Which cards come as a notice while Hasu is closed (T35). */
  notices: 'urgent' | 'off'
  /** The kinds of notice that are off (T39); the others come. */
  noticesOff: NoticeKind[]
  /** Notices over a full-screen app. The shell applies it. */
  overFullScreen: boolean
  /** Minutes at the computer with no break before Hasu asks you to stand: 30 to 300. */
  breakAfter: number
  /** When work ends, HH:MM. */
  workEnd: string
  /** Your day (T36): school and work days, 0 is Sunday. A new day is planned from these. */
  workdays: number[]
  /** Open the day, HH:MM: quiet hours end. */
  openAt: string
  /** Close the day, HH:MM: "Shut down the day" starts. */
  closeAt: string
  /** At the school gate, HH:MM. */
  pickup: string
  /** The habits Close counts. */
  habits: HabitDef[]
}

export const DEFAULT_SETTINGS: Settings = {
  login: true,
  sound: true,
  theme: 'system',
  keys: { open: 'Alt+Space', pause: 'Control+Alt+KeyP', noticeDo: 'Control+Alt+Enter', noticeBack: 'Control+Alt+ArrowRight' },
  notices: 'urgent',
  noticesOff: [],
  overFullScreen: true,
  breakAfter: 120,
  workEnd: '18:00',
  workdays: [1, 2, 3, 4, 5],
  openAt: '07:00',
  closeAt: '21:30',
  pickup: '16:30',
  habits: DEFAULT_HABITS,
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/
const minuteOfDay = (t: string) => {
  const m = HHMM.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : 18 * 60
}

/** The choices the window offers. */
export const BREAK_CHOICES = [60, 90, 120, 150, 180]
/** HH:MM every `step` minutes, from `from` to `to`. */
const times = (from: string, to: string, step: number) => {
  const out: string[] = []
  for (let m = minuteOfDay(from); m <= minuteOfDay(to); m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  return out
}
export const WORK_END_CHOICES = times('16:00', '21:00', 30)
/** Before the 08:15 school run, with time for the morning routine. */
export const OPEN_CHOICES = times('05:30', '07:30', 30)
/** After bedtime (until 20:30). */
export const CLOSE_CHOICES = times('20:30', '23:00', 30)
/** After focus 3 starts (13:45) and before bedtime. */
export const PICKUP_CHOICES = times('15:00', '18:00', 15)
/** Close has room for this many. */
export const HABITS_MAX = 12

const breakOk = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 30 && n <= 300

/** What the panel uses of them. */
export const noticesFrom = (s: Settings): Notices => ({
  on: s.notices === 'urgent',
  breakAfter: s.breakAfter,
  workEnd: minuteOfDay(s.workEnd),
  ...(s.noticesOff.length ? { off: s.noticesOff } : {}),
})

/** The kinds of notice, in the order the window and chat name them (T39). */
export const NOTICE_KINDS: NoticeKind[] = ['leave', 'breaks', 'dayEnd']

/** Known kinds only, once each, in order. */
const kindsOf = (v: unknown): NoticeKind[] | undefined => (Array.isArray(v) ? NOTICE_KINDS.filter((k) => v.includes(k)) : undefined)

export const DEFAULT_NOTICES: Notices = noticesFrom(DEFAULT_SETTINGS)

/** What the day plan uses of them (T36). */
export const planFrom = (s: Settings): DayPlan => ({
  workdays: s.workdays,
  openAt: minuteOfDay(s.openAt),
  closeAt: minuteOfDay(s.closeAt),
  pickup: minuteOfDay(s.pickup),
  habits: s.habits,
})

export const DEFAULT_PLAN: DayPlan = planFrom(DEFAULT_SETTINGS)

/** The day's plan settings, the defaults until the shell has told them. */
export const planOf = (s: Pick<State, 'plan'>): DayPlan => s.plan ?? DEFAULT_PLAN

/** A habit's id from its name, as chat logs it: "log cold shower" is `cold-shower`. */
export const habitId = (label: string) => label.trim().toLowerCase().replace(/\s+/g, '-')

/**
 * A habit's name as typed in the window, if chat can log it ("log cold shower"): letters and
 * spaces, 2 to 30. Capitalised, spaces tidied.
 */
export const habitName = (raw: string): string | null => {
  const t = raw.trim().replace(/\s+/g, ' ')
  return /^[a-z][a-z ]{1,29}$/i.test(t) ? t[0].toUpperCase() + t.slice(1).toLowerCase() : null
}

const habitsOf = (raw: unknown): HabitDef[] | undefined => {
  if (!Array.isArray(raw)) return undefined
  const out: HabitDef[] = []
  for (const h of raw) {
    const o = h && typeof h === 'object' ? (h as Record<string, unknown>) : {}
    const ok = typeof o.id === 'string' && o.id && typeof o.label === 'string' && o.label.trim() && o.label.length <= 40 && (o.unit === 'count' || o.unit === 'min')
    if (ok && !out.some((x) => x.id === o.id)) out.push({ id: o.id as string, label: (o.label as string).trim(), unit: o.unit as HabitDef['unit'] })
  }
  return out.slice(0, HABITS_MAX)
}

const workdaysOf = (raw: unknown): number[] | undefined =>
  Array.isArray(raw) ? [...new Set(raw.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : undefined

const oneOf = (raw: unknown, choices: string[], d: string) => (typeof raw === 'string' && choices.includes(raw) ? raw : d)

/** The day's notice settings, the defaults until the shell has told them. */
export const noticesOf = (s: Pick<State, 'notices'>): Notices => s.notices ?? DEFAULT_NOTICES

export const KEY_ACTIONS: KeyAction[] = ['open', 'pause', 'noticeDo', 'noticeBack']

/** The keys the shell can register (global-hotkey's names), as `KeyboardEvent.code`. */
const NAMED = [
  'Backquote', 'Backslash', 'BracketLeft', 'BracketRight', 'Comma', 'Equal', 'Minus', 'Period', 'Quote', 'Semicolon', 'Slash',
  'Backspace', 'Enter', 'Space', 'Tab', 'Delete', 'End', 'Home', 'PageDown', 'PageUp',
  'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Escape',
]
const CODES = new Set([
  ...NAMED,
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`),
  ...'0123456789'.split('').map((d) => `Digit${d}`),
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
])
/** In this order, as the shell expects them. */
const MODS = [
  ['ctrlKey', 'Control', '⌃'],
  ['altKey', 'Alt', '⌥'],
  ['shiftKey', 'Shift', '⇧'],
  ['metaKey', 'Super', '⌘'],
] as const

type Pressed = { code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }

/** The shortcut for keys pressed, or null: it needs Control, Option or Command, and one key. */
export const accelOf = (e: Pressed): string | null => {
  if (!CODES.has(e.code) || !(e.ctrlKey || e.altKey || e.metaKey)) return null
  return [...MODS.filter(([k]) => e[k]).map(([, name]) => name), e.code].join('+')
}

/** A shortcut Hasu can register: known modifiers in order, then one known key. */
const valid = (accel: string) => {
  const parts = accel.split('+')
  const code = parts.pop()!
  const names: string[] = MODS.map(([, n]) => n)
  const order = parts.map((p) => names.indexOf(p))
  return CODES.has(code) && parts.length > 0 && order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1])) && parts.some((p) => p !== 'Shift')
}

const SYMBOL: Record<string, string> = {
  Space: 'Space', Enter: '↩', Tab: '⇥', Backspace: '⌫', Delete: '⌦', Escape: 'Esc',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Home: '↖', End: '↘', PageUp: '⇞', PageDown: '⇟',
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
}

/** A shortcut as the keys on a Mac keyboard: `Control+Alt+KeyP` → ⌃ ⌥ P. */
export const keyLabel = (accel: string): string[] =>
  accel.split('+').map((p) => MODS.find(([, n]) => n === p)?.[2] ?? SYMBOL[p] ?? p.replace(/^(Key|Digit)/, ''))

/** Which other action already uses this shortcut, if any. */
export const takenBy = (keys: Keys, action: KeyAction, accel: string): KeyAction | undefined =>
  KEY_ACTIONS.find((a) => a !== action && keys[a] === accel)

const THEMES: Theme[] = ['system', 'dark', 'light']

/** Settings from the store, each field falling back to its default when missing or wrong. */
export const settingsOf = (raw: unknown): Settings => {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const k = o.keys && typeof o.keys === 'object' ? (o.keys as Record<string, unknown>) : {}
  const d = DEFAULT_SETTINGS
  const keys = Object.fromEntries(
    KEY_ACTIONS.map((a) => {
      const v = k[a]
      return [a, v === null ? null : typeof v === 'string' && valid(v) ? v : d.keys[a]]
    }),
  ) as Keys
  return {
    login: typeof o.login === 'boolean' ? o.login : d.login,
    sound: typeof o.sound === 'boolean' ? o.sound : d.sound,
    theme: THEMES.includes(o.theme as Theme) ? (o.theme as Theme) : d.theme,
    keys,
    notices: o.notices === 'off' || o.notices === 'urgent' ? o.notices : d.notices,
    noticesOff: kindsOf(o.noticesOff) ?? d.noticesOff,
    overFullScreen: typeof o.overFullScreen === 'boolean' ? o.overFullScreen : d.overFullScreen,
    breakAfter: breakOk(o.breakAfter) ? o.breakAfter : d.breakAfter,
    workEnd: typeof o.workEnd === 'string' && HHMM.test(o.workEnd) ? o.workEnd : d.workEnd,
    workdays: workdaysOf(o.workdays) ?? d.workdays,
    openAt: oneOf(o.openAt, OPEN_CHOICES, d.openAt),
    closeAt: oneOf(o.closeAt, CLOSE_CHOICES, d.closeAt),
    pickup: oneOf(o.pickup, PICKUP_CHOICES, d.pickup),
    habits: habitsOf(o.habits) ?? d.habits,
  }
}
