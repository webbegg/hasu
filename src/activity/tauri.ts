import type { DesktopBridge, TrackerEvent, TrayAction } from './feed'

/**
 * The Tauri shell (src-tauri) as `window.hasuDesktop`. The Rust side reads only the app in
 * front, idle seconds, lock and sleep, and emits them as `hasu://activity`. This file only
 * passes them on, with nothing but the contract's fields.
 */

export const ACTIVITY_EVENT = 'hasu://activity'
/** Pause or Resume from the menu bar lotus's menu (T29). */
export const TRAY_EVENT = 'hasu://tray'

/** The part of `window.__TAURI__` (withGlobalTauri) that Hasu uses. */
export type TauriGlobal = {
  event: { listen: (name: string, cb: (e: { payload: unknown }) => void) => Promise<() => void> }
  core: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> }
}

const KINDS = new Set(['app', 'idle', 'lock', 'unlock', 'sleep', 'wake'])

/** Keep only the contract's fields, so nothing else (a title, a URL) can reach Hasu. */
const asTracker = (p: unknown): TrackerEvent | null => {
  if (!p || typeof p !== 'object') return null
  const o = p as Record<string, unknown>
  if (typeof o.t !== 'string' || !KINDS.has(o.t) || typeof o.time !== 'number') return null
  if (o.t === 'app') return typeof o.app === 'string' ? { t: 'app', time: o.time, app: o.app } : null
  if (o.t === 'idle') return typeof o.seconds === 'number' ? { t: 'idle', time: o.time, seconds: o.seconds } : null
  return { t: o.t as 'lock' | 'unlock' | 'sleep' | 'wake', time: o.time }
}

export const tauriBridge = (tauri: TauriGlobal): DesktopBridge => ({
  onActivity(cb) {
    let done = false
    let unlisten: (() => void) | undefined
    const pass = (p: unknown) => {
      const e = asTracker(p)
      if (e && !done) cb(e)
    }
    void tauri.event
      .listen(ACTIVITY_EVENT, (e) => pass(e.payload))
      .then((un) => (done ? un() : (unlisten = un)))
      .catch(() => {})
    // The app already in front when Hasu subscribes.
    void tauri.core
      .invoke('activity_now')
      .then(pass)
      .catch(() => {})
    return () => {
      done = true
      unlisten?.()
    }
  },
  onTray(cb) {
    let done = false
    let unlisten: (() => void) | undefined
    void tauri.event
      .listen(TRAY_EVENT, (e) => {
        if (!done && (e.payload === 'pause' || e.payload === 'resume')) cb(e.payload as TrayAction)
      })
      .then((un) => (done ? un() : (unlisten = un)))
      .catch(() => {})
    return () => {
      done = true
      unlisten?.()
    }
  },
  setPaused(paused) {
    void tauri.core.invoke('tray_paused', { paused }).catch(() => {})
  },
})

/** A haptic tick on a Force Touch trackpad (the swipe line, T26). In a browser, nothing. */
export const haptic = (g: Record<string, unknown> = globalThis as unknown as Record<string, unknown>) => {
  const tauri = g.__TAURI__ as Partial<TauriGlobal> | undefined
  tauri?.core?.invoke?.('haptic')?.catch(() => {})
}

/** Inside the Tauri shell, expose the bridge as `window.hasuDesktop`. Elsewhere, nothing. */
export const installDesktop = (g: Record<string, unknown> = globalThis as unknown as Record<string, unknown>) => {
  const tauri = g.__TAURI__ as Partial<TauriGlobal> | undefined
  if (tauri?.event && tauri.core && !g.hasuDesktop) g.hasuDesktop = tauriBridge(tauri as TauriGlobal)
}
