import { describe, expect, it } from 'vitest'
import type { ActivityEvent } from './activity'
import { initialState, reduce } from './machine'
import { activityRules } from './signals'
import { at } from './time'
import type { State, Step } from './types'

/** A fresh mock day with no memory, at `now`, after these tracker events. */
const day = (now: string, events: ActivityEvent[], patch: Partial<State> = {}): State =>
  reduce({ ...initialState(at(now)), learned: {}, patterns: [], ...patch }, { type: 'activity', events })

const cards = (s: State) => activityRules(s).flatMap((r) => r.steps.flatMap((x: Step) => (x.type === 'card' && x.card.kind === 'nudge' ? [x.card] : [])))
const said = (s: State) => activityRules(s).flatMap((r) => r.steps.flatMap((x: Step) => (x.type === 'say' && typeof x.text === 'string' ? [x.text] : [])))

describe('hyperfocus: 2 hours with no break', () => {
  const long = (_now: string, switchAt?: string): ActivityEvent[] => [
    { t: 'app', at: at('12:00'), app: 'Code' },
    ...(switchAt ? [{ t: 'app' as const, at: at(switchAt), app: 'Slack' }] : []),
  ]

  it('speaks at an app switch, once 2 hours have passed', () => {
    const c = cards(day('14:05', long('14:05', '14:04')))
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ signal: 'hyperfocus', action: 'stand', why: '2 h 5 min at the computer with no break.' })
  })

  it('waits for a switch, up to 2 h 30 min', () => {
    expect(cards(day('14:10', long('14:10')))).toHaveLength(0)
    expect(cards(day('14:31', long('14:31')))).toHaveLength(1)
  })

  it('not before 2 hours, and never when you just came back', () => {
    expect(cards(day('13:30', long('13:30', '13:29')))).toHaveLength(0)
  })

  it('after the time you set (T35): at a switch from then, or 30 min later at the latest', () => {
    const notices = { on: true, breakAfter: 60, workEnd: at('18:00') }
    expect(cards(day('12:59', long('12:59', '12:58'), { notices }))).toHaveLength(0)
    expect(cards(day('13:01', long('13:01', '13:00'), { notices }))).toHaveLength(1)
    expect(cards(day('13:20', long('13:20'), { notices }))).toHaveLength(0)
    expect(cards(day('13:31', long('13:31'), { notices }))).toHaveLength(1)
  })
})

describe('drift: a focus block going to messages and the browser', () => {
  const drift: ActivityEvent[] = [
    { t: 'app', at: at('09:12'), app: 'Code' },
    { t: 'app', at: at('09:20'), app: 'Slack' },
    { t: 'app', at: at('09:27'), app: 'Google Chrome' },
    { t: 'app', at: at('09:33'), app: 'Slack' },
  ]

  it('offers 2 minutes on the task, once per block', () => {
    const c = cards(day('09:40', drift))
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ signal: 'drift', action: 'restart', why: 'Focus block 1: 20 of the last 20 min in messages and the browser.' })
  })

  it('not outside a focus block, and not under 15 of 20 min', () => {
    expect(cards(day('10:50', drift.map((e) => ({ ...e, at: e.at + 90 }))))).toHaveLength(0)
    const some: ActivityEvent[] = [
      { t: 'app', at: at('09:12'), app: 'Code' },
      { t: 'app', at: at('09:30'), app: 'Slack' },
    ]
    expect(cards(day('09:40', some))).toHaveLength(0)
  })
})

describe('back after time away', () => {
  const away: ActivityEvent[] = [
    { t: 'app', at: at('09:12'), app: 'Code' },
    { t: 'lock', at: at('09:30') },
    { t: 'unlock', at: at('09:55') },
  ]

  it('says how long, what runs now, and where you stopped', () => {
    expect(said(day('09:56', away, { breadcrumb: 'the cart test, line 40' }))).toEqual([
      'You were away 25 min. Focus block 1 runs until 10:40. Where you stopped: the cart test, line 40.',
    ])
  })

  it('nothing after a short break, or later than 2 minutes after return', () => {
    expect(said(day('09:56', [away[0], { t: 'lock', at: at('09:45') }, away[2]]))).toEqual([])
    expect(said(day('10:00', away))).toEqual([])
  })
})

describe('the same limits as every signal', () => {
  it('nothing while Hasu is quiet for you, or the Too much screen is open', () => {
    const events: ActivityEvent[] = [{ t: 'app', at: at('12:00'), app: 'Code' }]
    expect(activityRules(day('14:40', events, { hush: true }))).toEqual([])
    expect(activityRules(day('14:40', events, { relief: { id: 'r', step: 'name' } }))).toEqual([])
  })

  it('nothing while tracking is paused', () => {
    const events: ActivityEvent[] = [
      { t: 'app', at: at('12:00'), app: 'Code' },
      { t: 'pause', at: at('14:00') },
    ]
    expect(activityRules(day('14:40', events))).toEqual([])
  })
})
