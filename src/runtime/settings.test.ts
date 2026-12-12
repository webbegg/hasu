import { describe, expect, it } from 'vitest'
import { changeBySaying, heardSettings, latest, noticesHeard, ownSettings, planHeard, replyOf, soundOf, soundSync, wantsSettings, whenDrawn } from './settings'
import { DEFAULT_PLAN, DEFAULT_SETTINGS } from '../domain/settings'

describe('settings in the panel', () => {
  it('the notice settings reach the panel only when they changed (T35)', () => {
    const now = { on: true, breakAfter: 120, workEnd: 1080 }
    expect(noticesHeard(now, { notices: 'urgent', breakAfter: 120, workEnd: '18:00' })).toBeNull()
    expect(noticesHeard(now, { notices: 'off', breakAfter: 120, workEnd: '18:00' })).toEqual({ type: 'notices', notices: { ...now, on: false } })
    expect(noticesHeard(undefined, { breakAfter: 90 })).toEqual({ type: 'notices', notices: { on: true, breakAfter: 90, workEnd: 1080 } })
    // A kind turned off or on again is a change too (T39).
    expect(noticesHeard(now, { noticesOff: ['breaks'] })).toEqual({ type: 'notices', notices: { ...now, off: ['breaks'] } })
    expect(noticesHeard({ ...now, off: ['breaks'] }, { noticesOff: [] })).toEqual({ type: 'notices', notices: now })
    expect(noticesHeard({ ...now, off: ['breaks'] }, { noticesOff: ['breaks'] })).toBeNull()
  })

  it('your day reaches the panel only when it changed (T36)', () => {
    expect(planHeard(DEFAULT_PLAN, {})).toBeNull()
    expect(planHeard(DEFAULT_PLAN, { pickup: '17:00' })).toEqual({ type: 'plan', plan: { ...DEFAULT_PLAN, pickup: 1020 } })
    expect(planHeard(DEFAULT_PLAN, { habits: [] })).toEqual({ type: 'plan', plan: { ...DEFAULT_PLAN, habits: [] } })
    expect(planHeard(undefined, {})).toEqual({ type: 'plan', plan: DEFAULT_PLAN })
  })

  it('a day with no plan of its own takes the settings last heard from the shell, before the copy loaded at start', () => {
    expect(ownSettings(null)).toEqual({})
    expect(ownSettings(JSON.stringify({ pickup: '17:00' })).plan?.pickup).toBe(1020)
    heardSettings({ pickup: '17:30' })
    expect(ownSettings(JSON.stringify({ pickup: '17:00' })).plan?.pickup).toBe(1050)
    expect(ownSettings(null).notices).toEqual({ on: true, breakAfter: 120, workEnd: 1080 })
  })

  it('"settings" in chat opens them', () => {
    for (const t of ['settings', 'Settings.', 'open settings', 'Open the settings']) expect(wantsSettings(t)).toBe(true)
    for (const t of ['settings are odd', 'no settings', 'open the door']) expect(wantsSettings(t)).toBe(false)
  })

  it('the saved sound wins at start; only later changes go back to the shell', async () => {
    const calls: [string, unknown][] = []
    const sounds: boolean[] = []
    const invoke = async (cmd: string, args?: unknown) => {
      calls.push([cmd, args])
      return cmd === 'settings_get' ? { settings: { sound: false } } : undefined
    }
    const sync = soundSync(invoke, (on) => sounds.push(on))
    // The panel starts with sounds on; that is not a choice, so it is not saved.
    sync.changed(true)
    await sync.start(true)
    expect(sounds).toEqual([false])
    expect(calls.map(([c]) => c)).toEqual(['settings_get'])
    // The state follows (false): nothing new to tell. Then "sounds on" in chat is told.
    sync.changed(false)
    sync.changed(true)
    expect(calls.slice(1)).toEqual([['settings_sound', { on: true }]])
  })

  it('without a shell answer, the panel keeps its sound and tells later changes', async () => {
    const calls: string[] = []
    const sync = soundSync(async (cmd) => {
      calls.push(cmd)
      throw new Error('no shell')
    }, () => {})
    await sync.start(true)
    sync.changed(false)
    expect(calls).toEqual(['settings_get', 'settings_sound'])
  })

  it('takes the sound from the shell, and nothing else', () => {
    expect(soundOf({ sound: false, theme: 'dark' })).toBe(false)
    expect(soundOf({ sound: 'no' })).toBeUndefined()
    expect(soundOf(null)).toBeUndefined()
  })

  it("reads the shell's answer for the window, with defaults for what is missing", () => {
    const r = replyOf({ settings: { login: false, keys: { open: null } }, version: '0.1.0', login: 'approval', failed: ['pause', 'nope'] })
    expect(r.settings.login).toBe(false)
    expect(r.settings.keys.open).toBeNull()
    expect(r.settings.keys.pause).toBe('Control+Alt+KeyP')
    expect(r.version).toBe('0.1.0')
    expect(r.login).toBe('approval')
    expect(r.failed).toEqual(['pause'])
    expect(replyOf(undefined)).toMatchObject({ version: '', login: 'unavailable', failed: [] })
  })
})

describe('answers from the shell in the Settings window', () => {
  it('keeps only the answer to the last change, so a quick second click is not undone', () => {
    const l = latest()
    const first = l.next()
    const second = l.next()
    expect(l.current(first)).toBe(false)
    expect(l.current(second)).toBe(true)
  })

  it('drops a reload that began before a change', () => {
    const l = latest()
    const load = l.now()
    l.next()
    expect(l.current(load)).toBe(false)
    expect(l.current(l.now())).toBe(true)
  })
})

describe('a setting said in chat (T37)', () => {
  const shell = (reply: Record<string, unknown> = {}) => {
    const calls: [string, Record<string, unknown> | undefined][] = []
    const invoke = async (cmd: string, args?: Record<string, unknown>) => {
      calls.push([cmd, args])
      return { settings: cmd === 'settings_set' ? args?.settings : DEFAULT_SETTINGS, version: '1', login: 'on', failed: [], ...reply }
    }
    return { calls, invoke }
  }

  it('reads what the shell has, then saves the change as the window would', async () => {
    const s = shell()
    expect(await changeBySaying('dark mode', s.invoke)).toBe('Appearance: dark.')
    expect(s.calls).toEqual([
      ['settings_get', undefined],
      ['settings_set', { settings: { ...DEFAULT_SETTINGS, theme: 'dark' }, login: null }],
    ])
  })

  it('login goes beside the settings; macOS asking for approval is said', async () => {
    const s = shell({ login: 'approval' })
    expect(await changeBySaying('open at login', s.invoke)).toBe(
      'Hasu opens when you log in to this Mac. macOS asks you to allow it: System Settings, General, Login Items.',
    )
    expect(s.calls[1]).toEqual(['settings_set', { settings: DEFAULT_SETTINGS, login: true }])
  })

  it('a shortcut macOS did not take is said; a reply that changes nothing saves nothing', async () => {
    const s = shell({ failed: ['open'] })
    expect(await changeBySaying('open shortcut control option h', s.invoke)).toBe('Open Hasu is now ⌃ ⌥ H. Another app already uses ⌃ ⌥ H, so it does not work yet.')
    const list = shell()
    await changeBySaying('shortcuts', list.invoke)
    expect(list.calls.map(([c]) => c)).toEqual(['settings_get'])
  })

  it('outside the Mac app, or when the shell fails, it says so', async () => {
    expect(await changeBySaying('dark mode', undefined)).toBe('Settings are only in the Mac app.')
    expect(await changeBySaying('dark mode', async () => Promise.reject(new Error('x')))).toBe('That did not save. Nothing changed.')
  })

  it('a shell that does not answer does not hold the chat (review R4-001)', async () => {
    // It may still save late, so it does not say nothing changed (review R4-003).
    expect(await changeBySaying('dark mode', () => new Promise(() => {}), 20)).toBe('The Mac app did not answer in time. Say "settings" to see what it has.')
  })
})

describe('the Settings window tells the shell its rows are drawn (T34)', () => {
  /** A timer you run by hand. */
  const timers = () => {
    const due = new Map<number, () => void>()
    let n = 0
    return {
      due,
      set: (f: () => void, ms?: number) => (expect(ms ?? 0).toBe(0), due.set(++n, f), n),
      clear: (id: number) => void due.delete(id),
      run: () => [...due.entries()].forEach(([id, f]) => (due.delete(id), f())),
    }
  }

  it('on a timer, not a frame (a hidden window may get none), once', () => {
    const t = timers()
    let told = 0
    whenDrawn(() => told++, t)
    expect(told).toBe(0)
    expect(t.due.size).toBe(1)
    t.run()
    t.run()
    expect(told).toBe(1)
  })

  it('not when the window is gone first, and nothing without a listener', () => {
    const t = timers()
    let told = 0
    const stop = whenDrawn(() => told++, t)
    stop()
    t.run()
    expect(told).toBe(0)
    whenDrawn(undefined, t)
    expect(() => t.run()).not.toThrow()
  })
})
