import { useEffect, useRef } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import { KEY_ACTIONS, keyLabel, noticesFrom, planFrom, settingsOf, type KeyAction, type Settings } from '../domain/settings'
import { settingsSaid } from '../domain/said'
import type { Action, DayPlan, Notices } from '../domain/types'

/**
 * The panel's side of Settings (T34). The Mac shell owns the settings (src-tauri/src/prefs.rs);
 * the panel keeps the sound in its state, so the two follow each other here.
 */

/** Shell → every window: the settings changed. */
export const SETTINGS_EVENT = 'hasu://settings'
/** Shell → panel: the Open Hasu shortcut, so the cursor goes to the message box. */
export const FOCUS_EVENT = 'hasu://focus'
/** To the Settings window: the login switch, once macOS has answered (src-tauri/src/prefs.rs). */
export const LOGIN_EVENT = 'hasu://settings-login'
/** Shell → notice: a notice shortcut, "do" or "back". */
export const NOTICE_KEY_EVENT = 'hasu://notice-key'

export type Login = 'on' | 'off' | 'approval' | 'unavailable'
export type Reply = { settings: Settings; version: string; login: Login; failed: KeyAction[] }

const LOGINS: Login[] = ['on', 'off', 'approval', 'unavailable']
/** The login switch in a `LOGIN_EVENT`, if it is one. */
export const loginOf = (p: unknown): Login | undefined => LOGINS.find((l) => l === p)

/** The shell's answer to `settings_get` and `settings_set`. */
export const replyOf = (raw: unknown): Reply => {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    settings: settingsOf(o.settings),
    version: typeof o.version === 'string' ? o.version : '',
    login: LOGINS.includes(o.login as Login) ? (o.login as Login) : 'unavailable',
    failed: KEY_ACTIONS.filter((a) => Array.isArray(o.failed) && o.failed.includes(a)),
  }
}

/** The sound in a settings event, if it has one. */
export const soundOf = (p: unknown): boolean | undefined => {
  const s = p && typeof p === 'object' ? (p as Record<string, unknown>).sound : undefined
  return typeof s === 'boolean' ? s : undefined
}

/** The notice settings in a settings event, as an action for the panel when they changed (T35). */
export const noticesHeard = (now: Notices | undefined, payload: unknown): Extract<Action, { type: 'notices' }> | null => {
  const n = noticesFrom(settingsOf(payload))
  const same = now && n.on === now.on && n.breakAfter === now.breakAfter && n.workEnd === now.workEnd && String(n.off ?? []) === String(now.off ?? [])
  return same ? null : { type: 'notices', notices: n }
}

/** Your day in a settings event, as an action for the panel when it changed (T36). */
export const planHeard = (now: DayPlan | undefined, payload: unknown): Extract<Action, { type: 'plan' }> | null => {
  const p = planFrom(settingsOf(payload))
  return now && JSON.stringify(p) === JSON.stringify(now) ? null : { type: 'plan', plan: p }
}

/**
 * The settings last heard from the shell. The shell saves them straight to SQLite, so the
 * panel's own copy of `hasu.settings` is only what was loaded at start.
 */
let lastHeard: unknown
export const heardSettings = (payload: unknown) => void (lastHeard = payload)

/** Your day and notices for a day that has none of its own (T36): last heard, else `stored`. */
export const ownSettings = (stored: string | null): Partial<{ plan: DayPlan; notices: Notices }> => {
  try {
    const raw = lastHeard ?? (stored ? JSON.parse(stored) : undefined)
    if (!raw) return {}
    const s = settingsOf(raw)
    return { plan: planFrom(s), notices: noticesFrom(s) }
  } catch {
    return {}
  }
}

/**
 * The shell answers off its main thread, so answers can arrive out of order: only the answer to
 * the latest change, or a reload begun after it, may draw.
 */
export const latest = () => {
  let n = 0
  return { next: () => ++n, now: () => n, current: (k: number) => k === n }
}

/** A timer, set and cleared; the page's own by default. */
export type Timer = { set: (f: () => void, ms?: number) => unknown; clear: (id: never) => void }
const pageTimer: Timer = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) }

/**
 * The Settings window's rows are drawn: tells the shell (`ready`), so it shows the window at once
 * from then on. A timer, not a frame: a hidden window may get no frames. Returns the cleanup.
 */
export const whenDrawn = (ready: (() => void) | undefined, timer: Timer = pageTimer) => {
  const id = timer.set(() => ready?.(), 0)
  return () => timer.clear(id as never)
}

/** "settings" or "open (the) settings", said in chat. */
export const wantsSettings = (text: string) => /^(open )?(the )?settings\.?$/i.test(text.trim())

const tauriOf = () => (globalThis as { __TAURI__?: Partial<TauriGlobal> }).__TAURI__

/** Opens the Settings window. False outside the Mac app. */
export const openSettings = () => {
  const core = tauriOf()?.core
  if (!core) return false
  void core.invoke('settings_open').catch(() => {})
  return true
}

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>

/** The shell's invoke in the Mac app, else undefined. */
export const shellInvoke = (): Invoke | undefined => {
  const core = tauriOf()?.core
  return core ? (cmd, args) => core.invoke(cmd, args) : undefined
}

/**
 * A setting said in chat (T37): read what the shell has, change it as the Settings window
 * would (`settings_set`), and say what happened. The reply is built by rule, never the model.
 */
export const changeBySaying = async (text: string, shell: Invoke | undefined, wait = 3000): Promise<string> => {
  if (!shell) return 'Settings are only in the Mac app.'
  // A shell that does not answer must not hold the chat's queue.
  const late = new Error('no answer')
  const invoke: Invoke = (cmd, args) =>
    new Promise((done, fail) => {
      const t = setTimeout(() => fail(late), wait)
      shell(cmd, args).then(
        (v) => (clearTimeout(t), done(v)),
        (e) => (clearTimeout(t), fail(e)),
      )
    })
  try {
    const now = replyOf(await invoke('settings_get')).settings
    const said = settingsSaid(text, now)
    if (!said) return 'That is not a setting I know.'
    if (!said.settings && said.login === undefined) return said.said
    const r = replyOf(await invoke('settings_set', { settings: said.settings ?? now, login: said.login ?? null }))
    const extra: string[] = []
    if (said.login && r.login === 'approval') extra.push('macOS asks you to allow it: System Settings, General, Login Items.')
    for (const a of r.failed) {
      const accel = r.settings.keys[a]
      if (accel && accel !== now.keys[a]) extra.push(`Another app already uses ${keyLabel(accel).join(' ')}, so it does not work yet.`)
    }
    return [said.said, ...extra].join(' ')
  } catch (e) {
    // A late answer may still save, so a timeout never says that nothing changed.
    return e === late ? 'The Mac app did not answer in time. Say "settings" to see what it has.' : 'That did not save. Nothing changed.'
  }
}

/**
 * The sound between the panel and the shell. At start the saved choice wins (the panel always
 * starts with sounds on, which is not a choice); after that, a change in the panel is told to
 * the shell, once, and a change from the window is taken.
 */
export const soundSync = (invoke: Invoke, set: (on: boolean) => void, saw: (settings: unknown) => void = () => {}) => {
  let ready = false
  /** What the shell has, as far as the panel knows. */
  let told: boolean | undefined
  return {
    start: async (current: boolean) => {
      try {
        const r = (await invoke('settings_get')) as { settings?: unknown } | undefined
        saw(r?.settings)
        const saved = soundOf(r?.settings)
        told = saved ?? current
        if (saved !== undefined && saved !== current) set(saved)
      } catch {
        told = current
      }
      ready = true
    },
    changed: (on: boolean) => {
      if (!ready || on === told) return
      told = on
      void invoke('settings_sound', { on }).catch(() => {})
    },
    /** A settings event: the sound in it, now also what the shell has. */
    heard: (payload: unknown) => {
      const s = soundOf(payload)
      if (s !== undefined) told = s
      return s
    },
  }
}

/**
 * The panel's sound and the shell's settings follow each other: a change in chat reaches the
 * Settings window, a change in the window reaches the panel; the notice settings only come from
 * the window (T35), and so does your day (T36). Also, the Open Hasu shortcut
 * puts the cursor in the message box (`focus`).
 */
export function useSettingsSync(
  sound: boolean,
  notices: Notices | undefined,
  plan: DayPlan | undefined,
  dispatch: (a: Action) => void,
  focus: () => void,
) {
  const current = useRef(sound)
  current.current = sound
  const shown = useRef(notices)
  shown.current = notices
  const planned = useRef(plan)
  planned.current = plan
  const live = useRef({ dispatch, focus })
  live.current = { dispatch, focus }
  const sync = useRef<ReturnType<typeof soundSync> | null>(null)

  useEffect(() => {
    const tauri = tauriOf()
    const core = tauri?.core
    const ev = tauri?.event
    if (!core || !ev) return
    // The notice settings only come from the shell: the panel takes them as they are.
    const take = (payload: unknown) => {
      if (payload && typeof payload === 'object') heardSettings(payload)
      const a = noticesHeard(shown.current, payload)
      if (a) {
        shown.current = a.notices
        live.current.dispatch(a)
      }
      // Your day (T36), the same way.
      const p = planHeard(planned.current, payload)
      if (p) {
        planned.current = p.plan
        live.current.dispatch(p)
      }
    }
    const s = soundSync(core.invoke, (on) => live.current.dispatch({ type: 'sound', on }), take)
    sync.current = s
    void s.start(current.current)
    const offs = [
      ev.listen(SETTINGS_EVENT, (e) => {
        take(e.payload)
        const on = s.heard(e.payload)
        if (on !== undefined && on !== current.current) live.current.dispatch({ type: 'sound', on })
      }),
      ev.listen(FOCUS_EVENT, () => live.current.focus()),
    ]
    return () => offs.forEach((off) => void off.then((un) => un()).catch(() => {}))
  }, [])

  useEffect(() => {
    sync.current?.changed(sound)
  }, [sound])
}
