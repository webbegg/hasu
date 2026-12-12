import type { Activity, Category } from './activity'
import { hhmm } from './time'
import type { Action, Minute } from './types'

/**
 * Tracking as the Settings window shows and changes it (T35). The panel owns it (the day's
 * `activity`), so chat and the window always agree: the panel sends this snapshot through the
 * shell, and the window's changes come back to the panel as actions. App names stay on this Mac:
 * the model never sees them.
 */

export type Tracking = {
  paused: boolean
  /** Since when it is on, or paused. Null before the day's first event. */
  since: Minute | null
  /** Apps counted as private, never named. */
  hidden: string[]
  /** Your own rules. */
  apps: Record<string, Category>
  /** Apps seen today, to pick from. Never the private ones. */
  seen: string[]
}

/** The kinds a rule can give an app, as the window names them. Private is its own row. */
export const KINDS: [Exclude<Category, 'private'>, string][] = [
  ['code', 'Code'],
  ['write', 'Writing'],
  ['design', 'Design'],
  ['read', 'Reading'],
  ['talk', 'Messages'],
  ['meet', 'Calls'],
  ['browse', 'Browser'],
  ['other', 'Other'],
]

export const trackingOf = (a: Activity): Tracking => {
  const names = [...a.stretches.map((s) => s.app), a.cur?.app].filter((x): x is string => !!x && !a.hidden.includes(x))
  return { paused: a.paused, since: a.since ?? null, hidden: a.hidden, apps: a.apps, seen: [...new Set(names)].sort() }
}

export const trackingLine = (t: Pick<Tracking, 'paused' | 'since'>): string => {
  if (t.paused) return `Paused${t.since !== null ? ` since ${hhmm(t.since)}` : ''}. On is the same as "resume tracking".`
  return `On${t.since !== null ? ` since ${hhmm(t.since)}` : ''}. Off is the same as "pause tracking".`
}

/** An app name as the window may send it: trimmed, not empty, not overlong. */
const appOf = (x: unknown) => {
  const app = typeof x === 'string' ? x.trim() : ''
  return app && app.length <= 80 ? app : null
}

/** A change from the window, as the panel's action. Anything else is dropped. */
export const trackingDoOf = (raw: unknown): Extract<Action, { type: 'appKind' | 'appForget' }> | null => {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const app = appOf(o.app)
  if (!app) return null
  if (o.t === 'forget') return { type: 'appForget', app }
  if (o.t !== 'kind') return null
  const kind = o.kind === 'private' ? 'private' : KINDS.find(([k]) => k === o.kind)?.[0]
  return kind ? { type: 'appKind', app, kind } : null
}

/** A snapshot from the shell, or null before the panel has sent one. */
export const trackingFrom = (raw: unknown): Tracking | null => {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!o || typeof o.paused !== 'boolean') return null
  const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [])
  const known = (k: unknown): k is Category => k === 'private' || KINDS.some(([x]) => x === k)
  const apps = Object.fromEntries(Object.entries(o.apps && typeof o.apps === 'object' ? o.apps : {}).filter(([, k]) => known(k))) as Record<string, Category>
  return { paused: o.paused, since: typeof o.since === 'number' ? o.since : null, hidden: strings(o.hidden), apps, seen: strings(o.seen) }
}
