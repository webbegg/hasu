import { describe, expect, it } from 'vitest'
import { ACTIVITY_EVENT, TRAY_EVENT, haptic, installDesktop, tauriBridge, type TauriGlobal } from './tauri'
import { trayStep, type TrackerEvent } from './feed'

/** A fake Tauri global: `emit` plays an event from the Rust side, `now` is what `activity_now` returns. */
const fake = (now: unknown = null) => {
  const handlers = new Map<string, (e: { payload: unknown }) => void>()
  const log = { unlistened: 0, invoked: [] as string[], args: [] as unknown[] }
  const tauri: TauriGlobal = {
    event: {
      listen: async (name, cb) => {
        handlers.set(name, cb)
        return () => {
          log.unlistened++
          handlers.delete(name)
        }
      },
    },
    core: {
      invoke: async (cmd, args) => {
        log.invoked.push(cmd)
        log.args.push(args)
        return now
      },
    },
  }
  const emit = (payload: unknown, name = ACTIVITY_EVENT) => handlers.get(name)?.({ payload })
  return { tauri, emit, log }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('tauriBridge', () => {
  it('passes the Rust events through as TrackerEvents', async () => {
    const f = fake()
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    f.emit({ t: 'app', time: 1, app: 'Code' })
    f.emit({ t: 'idle', time: 2, seconds: 7 })
    f.emit({ t: 'lock', time: 3 })
    expect(got).toEqual([
      { t: 'app', time: 1, app: 'Code' },
      { t: 'idle', time: 2, seconds: 7 },
      { t: 'lock', time: 3 },
    ])
  })

  it('starts with the app in front, so the first stretch is not lost', async () => {
    const f = fake({ t: 'app', time: 5, app: 'Slack' })
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    expect(f.log.invoked).toEqual(['activity_now'])
    expect(got).toEqual([{ t: 'app', time: 5, app: 'Slack' }])
  })

  it('drops payloads that are not events', async () => {
    const f = fake('nope')
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    f.emit(null)
    f.emit({ time: 1 })
    f.emit({ t: 3, time: 1 })
    expect(got).toEqual([])
  })

  it('never passes a window title or URL on, even if one arrives', async () => {
    const f = fake()
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    f.emit({ t: 'app', time: 1, app: 'Safari', title: 'Bank', url: 'https://x' })
    expect(got).toEqual([{ t: 'app', time: 1, app: 'Safari' }])
  })

  it('keeps only the contract fields on every kind of event', async () => {
    const f = fake()
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    const extra = { title: 'Bank', url: 'https://x', path: '/Applications/X.app' }
    f.emit({ t: 'idle', time: 1, seconds: 4, ...extra })
    for (const t of ['lock', 'unlock', 'sleep', 'wake']) f.emit({ t, time: 2, ...extra })
    expect(got).toEqual([
      { t: 'idle', time: 1, seconds: 4 },
      { t: 'lock', time: 2 },
      { t: 'unlock', time: 2 },
      { t: 'sleep', time: 2 },
      { t: 'wake', time: 2 },
    ])
  })

  it('drops a time or seconds sent as text', async () => {
    const f = fake()
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    f.emit({ t: 'app', time: '1', app: 'Code' })
    f.emit({ t: 'idle', time: 1, seconds: '4' })
    f.emit({ t: 'lock', time: '2' })
    expect(got).toEqual([])
  })

  it('a failing activity_now does not stop the live events', async () => {
    const f = fake()
    f.tauri.core.invoke = async () => {
      throw new Error('no command')
    }
    const got: TrackerEvent[] = []
    tauriBridge(f.tauri).onActivity((e) => got.push(e))
    await tick()
    f.emit({ t: 'app', time: 1, app: 'Code' })
    expect(got).toEqual([{ t: 'app', time: 1, app: 'Code' }])
  })

  it('unsubscribe stops events, also before listen resolves', async () => {
    const f = fake({ t: 'app', time: 5, app: 'Slack' })
    const got: TrackerEvent[] = []
    const stop = tauriBridge(f.tauri).onActivity((e) => got.push(e))
    stop()
    await tick()
    f.emit({ t: 'lock', time: 3 })
    expect(got).toEqual([])
    expect(f.log.unlistened).toBe(1)
  })
})

describe('the menu bar lotus (T29)', () => {
  it('passes on Pause and Resume from its menu, and nothing else', async () => {
    const f = fake()
    const got: string[] = []
    const stop = tauriBridge(f.tauri).onTray?.((a) => got.push(a))
    await tick()
    for (const p of ['pause', 'resume', 'quit', { action: 'pause' }, null]) f.emit(p, TRAY_EVENT)
    stop?.()
    f.emit('pause', TRAY_EVENT)
    expect(got).toEqual(['pause', 'resume'])
  })

  it('on a real day, Pause and Resume run the typed phrase; on a mock day, nothing, and the menu goes back to Pause', () => {
    expect(trayStep('pause', true)).toEqual({ phrase: 'pause tracking', paused: true })
    expect(trayStep('resume', true)).toEqual({ phrase: 'resume tracking', paused: false })
    expect(trayStep('pause', false)).toEqual({ paused: false })
  })

  it('tells the menu whether tracking is paused, so it offers the other one', () => {
    const f = fake()
    tauriBridge(f.tauri).setPaused?.(true)
    expect([f.log.invoked, f.log.args]).toEqual([['tray_paused'], [{ paused: true }]])
  })
})

describe('installDesktop', () => {
  it('sets window.hasuDesktop inside Tauri only', () => {
    const g: Record<string, unknown> = {}
    installDesktop(g)
    expect(g.hasuDesktop).toBeUndefined()
    g.__TAURI__ = fake().tauri
    installDesktop(g)
    expect(typeof (g.hasuDesktop as { onActivity: unknown }).onActivity).toBe('function')
  })
})

describe('haptic: a tick on the trackpad, in the Mac app only', () => {
  it('asks the Rust side for it', () => {
    const f = fake()
    haptic({ __TAURI__: f.tauri })
    expect(f.log.invoked).toEqual(['haptic'])
  })

  it('does nothing in a browser, and never throws', () => {
    expect(() => haptic({})).not.toThrow()
    const broken = { core: { invoke: () => Promise.reject(new Error('no')) } }
    expect(() => haptic({ __TAURI__: broken })).not.toThrow()
  })
})
