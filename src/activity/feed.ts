import { at } from '../domain/time'
import { minuteOf } from '../domain/live'
import type { ActivityEvent } from '../domain/activity'

/**
 * Where activity comes from. On the Mac, the desktop shell exposes `window.hasuDesktop`
 * (see docs/research/activity-tracking.md). In the browser there is no tracker: the
 * TEST bar plays made-up scenes instead.
 */

/** What the desktop tracker sends. `time` is epoch ms. Only the app name, never a window title. */
export type TrackerEvent =
  | { t: 'app'; time: number; app: string }
  | { t: 'idle'; time: number; seconds: number }
  | { t: 'lock' | 'sleep' | 'unlock' | 'wake'; time: number }

export type DesktopBridge = {
  /** Subscribe to tracker events. Returns an unsubscribe. */
  onActivity: (cb: (e: TrackerEvent) => void) => () => void
  /** Pause or Resume picked in the menu bar lotus's menu. Returns an unsubscribe. */
  onTray?: (cb: (action: TrayAction) => void) => () => void
  /** Tell the lotus's menu whether tracking is paused, so it offers the other one. */
  setPaused?: (paused: boolean) => void
}

export type TrayAction = 'pause' | 'resume'

/**
 * What Pause or Resume in the lotus's menu does. On a real day: the phrase you would type, so the
 * rule and Hasu's line are the same. On a mock day nothing is tracked, so nothing runs, and the
 * menu goes back to offering Pause.
 */
export const trayStep = (action: TrayAction, real: boolean): { phrase?: string; paused: boolean } =>
  real ? { phrase: action === 'pause' ? 'pause tracking' : 'resume tracking', paused: action === 'pause' } : { paused: false }

export const desktop = (): DesktopBridge | undefined => (globalThis as { hasuDesktop?: DesktopBridge }).hasuDesktop

/** Tracker time to Hasu's minute of the day. Bad input is dropped. */
export const toEvent = (e: TrackerEvent): ActivityEvent | null => {
  if (!e || typeof e.time !== 'number' || !Number.isFinite(e.time)) return null
  const m = minuteOf(new Date(e.time))
  switch (e.t) {
    case 'app':
      return typeof e.app === 'string' && e.app.trim() ? { t: 'app', at: m, app: e.app.trim().slice(0, 60) } : null
    case 'idle':
      return typeof e.seconds === 'number' && e.seconds >= 0 ? { t: 'idle', at: m, seconds: e.seconds } : null
    case 'lock':
    case 'sleep':
    case 'unlock':
    case 'wake':
      return { t: e.t, at: m }
    default:
      return null
  }
}

/** Made-up activity for the TEST bar: a time to jump to, and what happened before it. */
export type FeedScene = { label: string; at: string; events: ActivityEvent[] }

export const FEED_SCENES: FeedScene[] = [
  {
    label: 'Hyperfocus 2 h',
    at: '15:50',
    events: [
      { t: 'app', at: at('13:45'), app: 'Code' },
      { t: 'app', at: at('15:49'), app: 'Slack' },
    ],
  },
  {
    label: 'Drifting focus',
    at: '09:40',
    events: [
      { t: 'app', at: at('09:12'), app: 'Code' },
      { t: 'app', at: at('09:20'), app: 'Slack' },
      { t: 'app', at: at('09:27'), app: 'Google Chrome' },
      { t: 'app', at: at('09:33'), app: 'Slack' },
    ],
  },
  {
    label: 'Back after 26 min',
    at: '10:05',
    events: [
      { t: 'app', at: at('09:12'), app: 'Code' },
      { t: 'lock', at: at('09:38') },
      { t: 'unlock', at: at('10:04') },
    ],
  },
]
