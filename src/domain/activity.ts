import type { DayRecord } from './journal'
import { duration } from './time'
import type { Minute, State } from './types'

/**
 * What you do at the computer, as Hasu keeps it: stretches of one app, or away.
 * Research: docs/research/activity-tracking.md. The desktop tracker sends events
 * (the app in front, idle seconds, lock and sleep). Hasu never sees window titles,
 * keeps stretches for the day only, and keeps day totals in memory.
 * All of it is pure, so it runs and is tested without a Mac.
 */

export type Category = 'code' | 'write' | 'design' | 'read' | 'talk' | 'meet' | 'browse' | 'other' | 'private'

/** One stretch of time. `app` is left out for private apps and for away. */
export type Stretch = { start: Minute; end: Minute; app?: string; cat: Category | 'away' }

type Open = { start: Minute; app?: string; cat: Category | 'away'; why?: 'idle' | 'lock' }

export type Activity = {
  stretches: Stretch[]
  cur: Open | null
  /** The last app in front: where you come back to. */
  last: string | null
  /** Paused by you: nothing is recorded. */
  paused: boolean
  /** Your own rules: "Figma is code". */
  apps: Record<string, Category>
  /** Apps counted as "private", never named. */
  hidden: string[]
  /**
   * The minute of the tracker's last idle beat (every 5 to 10 s). Set only by a live tracker:
   * the TEST scenes send no beats. More than DEAF minutes without one means Hasu was not
   * listening (quit, restart, the mock Monday), and that time is not counted.
   */
  heard?: Minute
  /** Since when tracking is on (the day's first event, or a resume), or paused. */
  since?: Minute
}

export const EMPTY_ACTIVITY: Activity = { stretches: [], cur: null, last: null, paused: false, apps: {}, hidden: [] }

/** What the tracker sends. `at` is the minute of the day. `idle` is seconds since the last input. */
export type ActivityEvent =
  | { t: 'app'; at: Minute; app: string }
  | { t: 'idle'; at: Minute; seconds: number }
  | { t: 'lock' | 'sleep' | 'unlock' | 'wake' | 'pause' | 'resume'; at: Minute }

/** No input for this long is away. Shorter pauses are part of the work (reading, thinking). */
export const AWAY = 5

/** No tracker beat for this long: Hasu was not listening. */
export const DEAF = 2

/**
 * Hasu was not listening at `now`, while you were at the computer. Away (idle, lock, sleep)
 * stays away: the Mac sends no beats while it sleeps, and a gap while away is a break either way.
 */
export const deaf = (a: Activity, now: Minute) => a.heard !== undefined && now - a.heard > DEAF && a.cur?.cat !== 'away'

/** Where the open stretch ends: now, or the last beat Hasu heard. */
const until = (a: Activity, now: Minute) => (deaf(a, now) ? a.heard! : now)

const RULES: [RegExp, Category][] = [
  [/^(code|visual studio code|cursor|zed|xcode|intellij idea|webstorm|terminal|iterm2?|warp|ghostty|alacritty|kitty|neovim|sublime text)$/i, 'code'],
  [/^(figma|sketch|affinity designer|photoshop|illustrator|pixelmator pro)$/i, 'design'],
  [/^(notion|obsidian|pages|microsoft word|bear|ia writer|typora)$/i, 'write'],
  [/^(preview|books|kindle|reeder|readwise reader)$/i, 'read'],
  [/^(slack|mail|microsoft outlook|messages|whatsapp|telegram|discord|microsoft teams|linear)$/i, 'talk'],
  [/^(zoom\.us|zoom|facetime|webex)$/i, 'meet'],
  [/^(google chrome|safari|firefox|arc|brave browser|microsoft edge|opera|vivaldi)$/i, 'browse'],
]

export const categoryOf = (a: Activity, app: string): Category => {
  if (a.hidden.includes(app)) return 'private'
  return a.apps[app] ?? RULES.find(([re]) => re.test(app))?.[1] ?? 'other'
}

const opened = (a: Activity, app: string, start: Minute): Open => {
  const cat = categoryOf(a, app)
  return cat === 'private' ? { start, cat } : { start, app, cat }
}

/** Close the open stretch at `end`. Empty stretches are dropped, and the same app merges. */
const close = (a: Activity, end: Minute): Stretch[] => {
  const c = a.cur
  if (!c || end <= c.start) return a.stretches
  const s: Stretch = { start: c.start, end, cat: c.cat, ...(c.app ? { app: c.app } : {}) }
  const prev = a.stretches.at(-1)
  if (prev && prev.end === s.start && prev.cat === s.cat && prev.app === s.app) return [...a.stretches.slice(0, -1), { ...prev, end }]
  return [...a.stretches, s]
}

const away = (a: Activity, start: Minute, why: 'idle' | 'lock'): Activity => ({ ...a, stretches: close(a, start), cur: { start, cat: 'away', why } })
const back = (a: Activity, at: Minute): Activity => ({ ...a, stretches: close(a, at), cur: a.last ? opened(a, a.last, at) : null })

export const track = (a: Activity, e: ActivityEvent): Activity => {
  const flipped = (e.t === 'pause' && !a.paused) || (e.t === 'resume' && a.paused)
  const next = { ...step(heardAgain(a, e.at), e), since: flipped ? e.at : (a.since ?? e.at) }
  // Beats start it; once there is a live tracker, any of its events means Hasu is listening.
  return e.t === 'idle' || a.heard !== undefined ? { ...next, heard: e.at } : next
}

/** After a gap, the open stretch ends at the last beat, and a new one starts now. */
const heardAgain = (a: Activity, at: Minute): Activity => {
  // Locked, then Hasu stopped listening: the unlock may have been missed, so input brings you back.
  const gap = a.heard !== undefined && at - a.heard > DEAF
  if (gap && a.cur?.cat === 'away' && a.cur.why === 'lock') return { ...a, cur: { ...a.cur, why: 'idle' } }
  if (!deaf(a, at) || !a.cur) return a
  return { ...a, stretches: close(a, a.heard!), cur: a.last ? opened(a, a.last, at) : null }
}

const step = (a: Activity, e: ActivityEvent): Activity => {
  if (e.t === 'pause') return { ...a, stretches: close(a, e.at), cur: null, paused: true }
  if (e.t === 'resume') return a.paused ? { ...a, paused: false, cur: a.last ? opened(a, a.last, e.at) : null } : a
  if (a.paused) return e.t === 'app' ? { ...a, last: e.app } : a
  const isAway = a.cur?.cat === 'away'
  switch (e.t) {
    case 'app': {
      const next = { ...a, last: e.app }
      // Focus can move while you are away (a notification). Only input brings you back.
      if (isAway) return next
      if (a.cur && a.cur.app === e.app && a.cur.cat === categoryOf(a, e.app)) return next
      return { ...next, stretches: close(a, e.at), cur: opened(a, e.app, e.at) }
    }
    case 'idle': {
      const since = e.at - e.seconds / 60
      if (e.seconds >= AWAY * 60 && a.cur && !isAway) return away(a, Math.max(a.cur.start, since), 'idle')
      if (e.seconds < AWAY * 60 && isAway && a.cur?.why === 'idle') return back(a, Math.max(a.cur.start, since))
      return a
    }
    case 'lock':
    case 'sleep':
      if (isAway) return { ...a, cur: { ...a.cur!, why: 'lock' } }
      return a.cur ? away(a, e.at, 'lock') : a
    case 'unlock':
    case 'wake':
      return isAway ? back(a, e.at) : a
  }
}

/** Every stretch so far, the open one up to `now`. */
export const stretchesOf = (a: Activity, now: Minute): Stretch[] => {
  const c = a.cur
  const end = until(a, now)
  return c && end > c.start ? close(a, end) : a.stretches
}

const DEEP: Category[] = ['code', 'write', 'design']

export type Stats = {
  active: number
  away: number
  /** Minutes per kind, only the kinds you used. */
  byCat: Partial<Record<Category, number>>
  /** Code, writing and design. */
  deep: number
  /** App changes with no break between them. */
  switches: number
  /** The longest time at the computer without a break. */
  longest: number
}

export const statsOf = (a: Activity, from: Minute, to: Minute, now: Minute = to): Stats => {
  const x: Stats = { active: 0, away: 0, byCat: {}, deep: 0, switches: 0, longest: 0 }
  let prev: Stretch | null = null
  let run = 0
  for (const s of stretchesOf(a, now)) {
    const start = Math.max(s.start, from)
    const end = Math.min(s.end, to)
    if (end <= start) continue
    const m = end - start
    if (s.cat === 'away') {
      x.away += m
      prev = null
      run = 0
      continue
    }
    x.active += m
    x.byCat[s.cat] = (x.byCat[s.cat] ?? 0) + m
    if (DEEP.includes(s.cat)) x.deep += m
    const joined = prev && prev.end === s.start
    if (joined && prev!.app !== s.app) x.switches++
    run = joined ? run + m : m
    x.longest = Math.max(x.longest, run)
    prev = s
  }
  return x
}

/** Minutes at the computer since the last break. 0 when away or not tracking. */
export const runOf = (a: Activity, now: Minute): number => {
  if (!a.cur || a.cur.cat === 'away' || deaf(a, now)) return 0
  const all = stretchesOf(a, now)
  let run = 0
  for (let i = all.length - 1; i >= 0; i--) {
    const s = all[i]
    if (s.cat === 'away') break
    run += s.end - s.start
    if (i > 0 && all[i - 1].end !== s.start) break
  }
  return run
}

/** Minutes in each kind over the last `span` minutes. */
export const recent = (a: Activity, now: Minute, span: number) => statsOf(a, now - span, now, now)

/** The current stretch, when it started less than `within` minutes ago: an app switch, or a return. A good moment to speak. */
export const justChanged = (a: Activity, now: Minute, within = 2) => !!a.cur && now - a.cur.start <= within

/** The day as memory keeps it. No apps, no titles: totals only. */
export type DaySummary = { focusPlanned: number; focusDeep: number; active: number; switches: number; longest: number }

export const activityOf = (s: Pick<State, 'activity'>): Activity => s.activity ?? EMPTY_ACTIVITY

export const summaryOf = (s: State): DaySummary | undefined => {
  const a = activityOf(s)
  if (!a.stretches.length && !a.cur) return undefined
  let focusPlanned = 0
  let focusDeep = 0
  for (const b of s.blocks) {
    if (b.kind !== 'focus' || b.start >= s.now) continue
    const end = Math.min(b.end, s.now)
    focusPlanned += end - b.start
    focusDeep += statsOf(a, b.start, end, s.now).deep
  }
  const day = statsOf(a, 0, s.now)
  const r = Math.round
  return { focusPlanned: r(focusPlanned), focusDeep: r(focusDeep), active: r(day.active), switches: day.switches, longest: r(day.longest) }
}

const LABEL: Record<Category, string> = {
  code: 'code',
  write: 'writing',
  design: 'design',
  read: 'reading',
  talk: 'messages',
  meet: 'calls',
  browse: 'the browser',
  other: 'other apps',
  private: 'private',
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** For Close: plain totals. Never a score, never "productive". */
export const activityLine = (s: State): string | undefined => {
  const x = statsOf(activityOf(s), 0, s.now)
  if (x.active < 1) return undefined
  const top = (Object.entries(x.byCat) as [Category, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c, m]) => `${LABEL[c]} ${duration(m)}`)
  return `At the computer ${duration(x.active)}. ${capital(top.join(', '))}. Longest without a break ${duration(x.longest)}.`
}

/** For the model's brief: totals and the kind of app now. Never app names or titles. */
export const briefLine = (s: State): string | undefined => {
  const a = activityOf(s)
  if (a.paused) return 'Activity: tracking is paused by the user.'
  const x = statsOf(a, 0, s.now)
  if (x.active < 1) return undefined
  const kinds = (Object.entries(x.byCat) as [Category, number][])
    .sort((p, q) => q[1] - p[1])
    .slice(0, 3)
    .map(([c, m]) => `${LABEL[c]} ${duration(m)}`)
  const c = a.cur
  const now = !c || deaf(a, s.now)
    ? ''
    : c.cat === 'away'
      ? ` Now: away for ${duration(s.now - c.start)}.`
      : ` Now: ${LABEL[c.cat]} for ${duration(s.now - c.start)}, ${duration(runOf(a, s.now))} since the last break.`
  return `Activity today: at the computer ${duration(x.active)}, ${kinds.join(', ')}.${now}`
}

export type FocusRate = { per60: number; days: number }

/** Deep minutes per planned hour of focus, over the last 5 days that had focus. Needs 3. */
export const focusRate = (j: DayRecord[]): FocusRate | null => {
  const days = j.filter((d) => (d.activity?.focusPlanned ?? 0) > 0).slice(-5)
  if (days.length < 3) return null
  const planned = days.reduce((n, d) => n + d.activity!.focusPlanned, 0)
  const deep = days.reduce((n, d) => n + d.activity!.focusDeep, 0)
  return { per60: Math.round((deep / planned) * 60), days: days.length }
}

/** For Open: the real rate, and what it means for today's plan. An outside view, not a judgement. */
export const planLine = (s: State): string | undefined => {
  const r = s.focusRate
  const planned = s.blocks.filter((b) => b.kind === 'focus').reduce((n, b) => n + b.end - b.start, 0)
  if (!r || !planned) return undefined
  return `Over your last ${r.days} workdays, focus blocks gave you about ${r.per60} of every 60 min. Today has ${duration(planned)} of focus blocks: expect about ${duration((planned * r.per60) / 60)}.`
}
