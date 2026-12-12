import { describe, expect, it } from 'vitest'
import { EMPTY_ACTIVITY, track, type Activity } from './activity'
import { initialState, reduce } from './machine'
import { at } from './time'
import { KINDS, trackingDoOf, trackingFrom, trackingLine, trackingOf } from './tracking'

const day = (a: Partial<Activity>) => ({ ...EMPTY_ACTIVITY, ...a })

describe('tracking, as the Settings window shows it (T35)', () => {
  it('on since the first app of the day, or since the last pause or resume', () => {
    let a = track(EMPTY_ACTIVITY, { t: 'app', at: at('08:12'), app: 'Code' })
    a = track(a, { t: 'app', at: at('09:00'), app: 'Slack' })
    expect(a.since).toBe(at('08:12'))
    a = track(a, { t: 'pause', at: at('10:40') })
    expect(a.since).toBe(at('10:40'))
    // A resume while not paused changes nothing.
    a = track(a, { t: 'resume', at: at('11:00') })
    expect(a.since).toBe(at('11:00'))
    expect(track(a, { t: 'resume', at: at('11:30') }).since).toBe(at('11:00'))
  })

  it('a snapshot: paused, since, private apps, your rules, and the apps seen today (never the private ones)', () => {
    const a = day({
      since: at('08:12'),
      hidden: ['WhatsApp'],
      apps: { Figma: 'code' },
      stretches: [
        { start: at('08:12'), end: at('09:00'), app: 'Slack', cat: 'talk' },
        { start: at('09:00'), end: at('09:30'), cat: 'private' },
        { start: at('09:30'), end: at('10:00'), app: 'Code', cat: 'code' },
        { start: at('10:00'), end: at('10:05'), app: 'Slack', cat: 'talk' },
      ],
      cur: { start: at('10:05'), app: 'Arc', cat: 'browse' },
      last: 'Arc',
    })
    expect(trackingOf(a)).toEqual({ paused: false, since: at('08:12'), hidden: ['WhatsApp'], apps: { Figma: 'code' }, seen: ['Arc', 'Code', 'Slack'] })
    expect(trackingOf(EMPTY_ACTIVITY).since).toBeNull()
  })

  it('the line under the switch', () => {
    expect(trackingLine({ paused: false, since: at('08:12') })).toBe('On since 08:12. Off is the same as "pause tracking".')
    expect(trackingLine({ paused: true, since: at('10:40') })).toBe('Paused since 10:40. On is the same as "resume tracking".')
    expect(trackingLine({ paused: false, since: null })).toBe('On. Off is the same as "pause tracking".')
  })

  it('a change from the window: a kind for an app, or forget it; anything else is dropped', () => {
    expect(trackingDoOf({ t: 'kind', app: ' Figma ', kind: 'design' })).toEqual({ type: 'appKind', app: 'Figma', kind: 'design' })
    expect(trackingDoOf({ t: 'kind', app: 'Messages', kind: 'private' })).toEqual({ type: 'appKind', app: 'Messages', kind: 'private' })
    expect(trackingDoOf({ t: 'forget', app: 'Figma' })).toEqual({ type: 'appForget', app: 'Figma' })
    expect(trackingDoOf({ t: 'kind', app: 'Figma', kind: 'away' })).toBeNull()
    expect(trackingDoOf({ t: 'kind', app: '  ', kind: 'code' })).toBeNull()
    expect(trackingDoOf({ t: 'kind', app: 'x'.repeat(81), kind: 'code' })).toBeNull()
    expect(trackingDoOf({ t: 'pause' })).toBeNull()
    expect(trackingDoOf('forget')).toBeNull()
    expect(KINDS.map(([k]) => k)).not.toContain('private')
  })

  it('a snapshot from the shell: only kinds Hasu knows', () => {
    expect(trackingFrom({ paused: false, since: 5, hidden: ['A', 3], apps: { Figma: 'design', X: 'nope', Y: 7 }, seen: [] })).toEqual({
      paused: false,
      since: 5,
      hidden: ['A'],
      apps: { Figma: 'design' },
      seen: [],
    })
    expect(trackingFrom(null)).toBeNull()
  })

  it('forgetting an app drops its rule and makes it named again', () => {
    let s = initialState(at('09:00'))
    s = reduce(s, { type: 'appKind', app: 'Figma', kind: 'code' })
    s = reduce(s, { type: 'appKind', app: 'WhatsApp', kind: 'private' })
    s = reduce(s, { type: 'appForget', app: 'Figma' })
    s = reduce(s, { type: 'appForget', app: 'WhatsApp' })
    expect(s.activity.apps).toEqual({})
    expect(s.activity.hidden).toEqual([])
  })
})
