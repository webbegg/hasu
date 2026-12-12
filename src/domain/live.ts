import { dayFor } from './day'
import { modernName } from './legacy'
import { planOf } from './settings'
import { initialState, reduce } from './machine'
import { prevOf, runsOf, type DayRecord } from './journal'
import { learn } from './relief'
import { patternsOf } from './insights'
import type { DayPlan, Learned, Message, Minute, Pattern, Prev, State } from './types'
import { EMPTY_ACTIVITY, focusRate, type Activity, type FocusRate } from './activity'

/**
 * Your real day: the real clock, saved in the browser by date. A new date
 * starts fresh and carries only what is still yours: parked thoughts that
 * never came back, where you stopped, and the sound setting.
 */

const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const minuteOf = (d: Date): Minute => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60
const weekdayOf = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'long' })

export const realDay = (
  d: Date,
  carry: Partial<Pick<State, 'parked' | 'breadcrumb' | 'sound' | 'topics' | 'ideas' | 'insights' | 'activity' | 'notices' | 'plan' | 'muted' | 'asked'>> = {},
  prev: Prev | null = null,
  learned: Learned = {},
  patterns: Pattern[] = [],
  rate: FocusRate | null = null,
): State => ({
  ...initialState(minuteOf(d), { real: true, weekday: weekdayOf(d), blocks: dayFor(d, planOf(carry)), prev, learned, date: dayKey(d), patterns, focusRate: rate }),
  ...carry,
})

type Saved = { v: 1; key: string; state: State }

export const serialize = (s: State, d: Date): string => JSON.stringify({ v: 1, key: dayKey(d), state: s } satisfies Saved)

/** Saved before Hasu kept tracker beats: it last heard you when it saved, not when it reopens. */
const heardUntilSaved = (s: State): Activity => {
  const a = s.activity ?? EMPTY_ACTIVITY
  return a.cur && a.heard === undefined ? { ...a, heard: s.now } : a
}

/**
 * The restored day moved on to the time now, so its very first screen (the clock, the Now card,
 * the mode) is already right instead of changing a moment after it opens. A save from later than
 * now is left as it is: the catch-up resets it.
 */
export const openAt = (s: State, d: Date): State => {
  const now = minuteOf(d)
  return now > s.now ? reduce(s, { type: 'tick', now }) : s
}

/** Nothing is mid-flight after a reload: no typing, no queue, Hasu idle. */
const settle = (s: State): State => ({
  ...s,
  // Saved before habits existed.
  habits: s.habits ?? [],
  today: s.today ?? {},
  prev: s.prev ?? null,
  reliefs: s.reliefs ?? [],
  hush: s.hush ?? false,
  topics: s.topics ?? [],
  ideas: s.ideas ?? [],
  insights: s.insights ?? {},
  activity: heardUntilSaved(s),
  // The Too much screen does not come back after a reload.
  relief: null,
  // The Go through overlay is gone (T42): a day saved with it open comes back on the home.
  overlay: s.overlay === 'focus' ? 'focus' : 'none',
  agent: { status: 'idle' },
  messages: s.messages.map((m) => (m.streaming || m.queued ? { ...m, streaming: false, queued: false } : m)),
})

/** A saved plan Hasu can plan a day from. */
const planOk = (p: unknown): p is DayPlan => {
  const o = p as Partial<DayPlan> | undefined
  return !!o && Array.isArray(o.workdays) && Array.isArray(o.habits) && [o.openAt, o.closeAt, o.pickup].every((n) => Number.isFinite(n))
}

/** The lists a saved day must have as lists for the panel to draw it. */
const LISTS = ['messages', 'blocks', 'parked', 'reminders', 'wins', 'habits', 'reliefs', 'fired', 'topics', 'ideas'] as const
const NEEDED = new Set<string>(['messages', 'blocks', 'parked'])

/** Text holding JSON is read back; anything else is as it was. */
const unText = (v: unknown): unknown => {
  if (typeof v !== 'string') return v
  try {
    return JSON.parse(v)
  } catch {
    return v
  }
}

/** A list saved as text is read back; one that cannot be is empty; empty items go. */
const listOf = (v: unknown): unknown[] | undefined => {
  if (v === undefined) return v
  const l = unText(v)
  return Array.isArray(l) ? l.filter((x) => x !== null && x !== undefined) : []
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A saved day whose lists are not lists (a hand edit of the store) is mended, not thrown away. */
const mend = (s: State): State => {
  const out = { ...s } as Record<string, unknown>
  for (const k of LISTS) {
    const l = listOf(s[k])
    out[k] = l ?? (NEEDED.has(k) ? [] : undefined)
    if (out[k] === undefined) delete out[k]
  }
  // Tracking: mended the same way, or empty; app rules and private apps only when readable.
  const a = unText(s.activity)
  out.activity = isObject(a)
    ? { ...a, stretches: listOf(a.stretches) ?? [], apps: isObject(a.apps) ? a.apps : {}, hidden: Array.isArray(a.hidden) ? a.hidden : [] }
    : EMPTY_ACTIVITY
  // Written before the rename: the author was the app's old name.
  if (Array.isArray(out.messages)) out.messages = (out.messages as Message[]).map((m) => ({ ...m, from: modernName(m.from) }))
  return out as State
}

/** Your choices in a saved day, when they can be read: sound, notices, your day, app rules, private apps. */
const choicesOf = (old: State): Partial<State> => {
  const a = old.activity as unknown
  return {
    ...(typeof old.sound === 'boolean' ? { sound: old.sound } : {}),
    ...(isObject(old.notices) ? { notices: old.notices } : {}),
    ...(planOk(old.plan) ? { plan: old.plan } : {}),
    activity: {
      ...EMPTY_ACTIVITY,
      apps: isObject(a) && isObject(a.apps) ? (a.apps as State['activity']['apps']) : {},
      hidden: isObject(a) && Array.isArray(a.hidden) ? (a.hidden as string[]) : [],
    },
  }
}

/** What a day keeps of your choices when nothing saved has them: your saved settings. */
export type Own = Partial<Pick<State, 'plan' | 'notices'>>

const shownAtShutdown = (s: State) => s.messages.some((m) => m.card?.kind === 'wins' && m.card.status === 'closed')

/** `journal` is memory: it tells the new day what yesterday was. */
export const restore = (raw: string | null, d: Date, journal: DayRecord[] = [], own: Own = {}): State => {
  let saved: Saved | null = null
  try {
    const parsed = raw ? (JSON.parse(raw) as Saved) : null
    if (parsed?.v === 1 && parsed.state?.real) saved = parsed
  } catch {
    saved = null
  }
  const prev = prevOf(journal, d)
  const learned = learn(journal)
  const patterns = patternsOf(journal)
  const rate = focusRate(journal)
  // What the journal holds, beside its patterns (S20).
  const memory = { journalDays: journal.length, runs: runsOf(journal, dayKey(d)) }
  if (!saved) return { ...realDay(d, own, prev, learned, patterns, rate), ...memory }
  // A damaged day (a list not a list) is mended, so the panel can still draw it.
  saved = { ...saved, state: mend(saved.state) }
  if (saved.key === dayKey(d)) {
    const { focusRate: _old, ...today } = settle(saved.state)
    return {
      ...today,
      date: saved.key,
      learned,
      patterns,
      ...memory,
      ...(rate ? { focusRate: rate } : {}),
      ...(planOk(today.plan) ? {} : own.plan ? { plan: own.plan } : { plan: undefined }),
      ...(today.notices || !own.notices ? {} : { notices: own.notices }),
    }
  }
  const old = saved.state
  // Your choices, as Erase keeps them: your day plans the new one (T36); app rules last.
  // Yesterday's stretches do not: memory keeps only the totals.
  const mine = choicesOf(old)
  const plan = mine.plan ?? own.plan
  const notices = mine.notices ?? own.notices
  const fresh = realDay(
    d,
    {
      parked: shownAtShutdown(old) ? [] : old.parked.map((p) => ({ ...p, at: 0 })),
      breadcrumb: old.breadcrumb,
      ...(mine.sound !== undefined ? { sound: mine.sound } : {}),
      ...(notices ? { notices } : {}),
      // Not useful lasts its 14 days (T37).
      ...(old.muted ? { muted: old.muted } : {}),
      // The one pause question is never asked again (S21).
      ...(old.asked ? { asked: old.asked } : {}),
      ...(plan ? { plan } : {}),
      activity: mine.activity,
    },
    prev,
    learned,
    patterns,
    rate,
  )
  return { ...fresh, ...memory }
}

/**
 * Erase (T36): a fresh day for `d` that keeps only your choices: app rules, private apps, your
 * day, notices and sound. Null when nothing real was saved.
 */
export const afterErase = (raw: string | null, d: Date): string | null => {
  let old: State | undefined
  try {
    const parsed = raw ? (JSON.parse(raw) as Saved) : null
    if (parsed?.v === 1 && parsed.state?.real) old = parsed.state
  } catch {
    old = undefined
  }
  if (!old) return null
  return serialize(realDay(d, choicesOf(old)), d)
}
