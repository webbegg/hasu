import { useEffect, useRef } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import type { Activity } from '../domain/activity'
import { trackingDoOf, trackingOf } from '../domain/tracking'
import type { Action } from '../domain/types'

/**
 * The panel's side of the Tracking settings (T35). The panel owns tracking; it tells the shell
 * (src-tauri/src/prefs.rs, `tracking_state`), which tells the Settings window, and takes the
 * window's rule changes back as actions. Pause and resume come as the lotus's (`hasu://tray`).
 */

/** The Settings window → the panel: a rule for an app, or forget it. */
export const TRACKING_DO_EVENT = 'hasu://tracking-do'

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>

/**
 * Sends the snapshot only when it changed: beats and time passing are not changes. Null on a
 * mock day, which is not yours: the window has nothing to show or change.
 */
export const trackingSync = (invoke: Invoke) => {
  let told: string | undefined
  return {
    changed: (a: Activity | null) => {
      const state = a && trackingOf(a)
      const key = JSON.stringify(state)
      if (key === told) return
      told = key
      void invoke('tracking_state', { state }).catch(() => {})
    },
  }
}

const tauriOf = () => (globalThis as { __TAURI__?: Partial<TauriGlobal> }).__TAURI__

export function useTrackingSync(activity: Activity, real: boolean, dispatch: (a: Action) => void) {
  const live = useRef({ dispatch, real })
  live.current = { dispatch, real }
  const sync = useRef<ReturnType<typeof trackingSync> | null>(null)

  useEffect(() => {
    const tauri = tauriOf()
    if (!tauri?.core || !tauri.event) return
    sync.current = trackingSync(tauri.core.invoke)
    const off = tauri.event.listen(TRACKING_DO_EVENT, (e) => {
      const a = trackingDoOf(e.payload)
      if (a && live.current.real) live.current.dispatch(a)
    })
    return () => void off.then((un) => un()).catch(() => {})
  }, [])

  useEffect(() => {
    sync.current?.changed(real ? activity : null)
  }, [activity, real])
}
