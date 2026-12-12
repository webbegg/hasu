import { describe, expect, it } from 'vitest'
import { EMPTY_ACTIVITY, track } from '../domain/activity'
import { at } from '../domain/time'
import { trackingSync } from './tracking'

describe('tracking between the panel and the Settings window (T35)', () => {
  it('the panel tells the shell its tracking only when the window would see a change', () => {
    const sent: unknown[] = []
    const sync = trackingSync(async (cmd, args) => void sent.push([cmd, args]))
    let a = track(EMPTY_ACTIVITY, { t: 'app', at: at('08:12'), app: 'Code' })
    sync.changed(a)
    // A beat, or time passing in the same app: nothing the window shows.
    a = track(a, { t: 'idle', at: at('08:13'), seconds: 3 })
    sync.changed(a)
    expect(sent).toEqual([['tracking_state', { state: { paused: false, since: at('08:12'), hidden: [], apps: {}, seen: ['Code'] } }]])
    sync.changed(track(a, { t: 'pause', at: at('09:00') }))
    expect(sent).toHaveLength(2)
  })

  it('a mock day is not yours: the window gets nothing to show', () => {
    const sent: unknown[] = []
    const sync = trackingSync(async (cmd, args) => void sent.push([cmd, args]))
    sync.changed(null)
    sync.changed(null)
    expect(sent).toEqual([['tracking_state', { state: null }]])
  })
})
