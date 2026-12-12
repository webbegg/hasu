import { describe, expect, it } from 'vitest'
import { activityLine, categoryOf, EMPTY_ACTIVITY, focusRate, planLine, runOf, statsOf, stretchesOf, summaryOf, track, type Activity, type ActivityEvent } from './activity'
import { seedHistory, type DayRecord } from './journal'
import { patternsOf } from './insights'
import { initialState, reduce } from './machine'
import { conventions } from '../mock/assistant'
import { restore, serialize } from './live'
import type { State } from './types'
import { at } from './time'
import { closeSteps, openedLine } from './rituals'
import { brief } from '../brain/wire'
import { activityRules } from './signals'

const feed = (events: ActivityEvent[], a: Activity = EMPTY_ACTIVITY) => events.reduce(track, a)

describe('categoryOf: what kind of work an app is, by rule', () => {
  it('knows common apps', () => {
    expect(categoryOf(EMPTY_ACTIVITY, 'Code')).toBe('code')
    expect(categoryOf(EMPTY_ACTIVITY, 'Visual Studio Code')).toBe('code')
    expect(categoryOf(EMPTY_ACTIVITY, 'Slack')).toBe('talk')
    expect(categoryOf(EMPTY_ACTIVITY, 'Google Chrome')).toBe('browse')
    expect(categoryOf(EMPTY_ACTIVITY, 'Figma')).toBe('design')
    expect(categoryOf(EMPTY_ACTIVITY, 'Calculator')).toBe('other')
  })

  it('your rule wins, and a private app is never named', () => {
    const a = { ...EMPTY_ACTIVITY, apps: { Figma: 'code' as const }, hidden: ['Signal'] }
    expect(categoryOf(a, 'Figma')).toBe('code')
    const s = feed([{ t: 'app', at: at('09:00'), app: 'Signal' }], a)
    expect(stretchesOf(s, at('09:10'))).toEqual([{ start: at('09:00'), end: at('09:10'), cat: 'private' }])
  })
})

describe('track: app changes and idle become stretches', () => {
  it('closes a stretch when the app changes, and merges the same app', () => {
    const a = feed([
      { t: 'app', at: at('09:00'), app: 'Code' },
      { t: 'app', at: at('09:00'), app: 'Code' },
      { t: 'app', at: at('09:30'), app: 'Slack' },
    ])
    expect(stretchesOf(a, at('09:40'))).toEqual([
      { start: at('09:00'), end: at('09:30'), app: 'Code', cat: 'code' },
      { start: at('09:30'), end: at('09:40'), app: 'Slack', cat: 'talk' },
    ])
  })

  it('back-dates away to the last input, and resumes the last app on return', () => {
    // A beat a minute, as the tracker sends: no input from 09:24 to 09:50.
    const beats: ActivityEvent[] = []
    for (let m = at('09:00'); m <= at('10:00'); m++) beats.push({ t: 'idle', at: m, seconds: m > at('09:24') && m < at('09:50') ? (m - at('09:24')) * 60 : 0 })
    const a = feed([{ t: 'app', at: at('09:00'), app: 'Code' }, ...beats])
    const s = stretchesOf(a, at('10:00'))
    expect(s.map((x) => [x.cat, x.end - x.start])).toEqual([
      ['code', 24],
      ['away', 26],
      ['code', 10],
    ])
  })

  it('a short pause is not away', () => {
    const a = feed([
      { t: 'app', at: at('09:00'), app: 'Code' },
      { t: 'idle', at: at('09:30'), seconds: 3 * 60 },
    ])
    expect(stretchesOf(a, at('09:40')).map((x) => x.cat)).toEqual(['code'])
  })

  it('lock and sleep are away at once', () => {
    const a = feed([
      { t: 'app', at: at('09:00'), app: 'Code' },
      { t: 'lock', at: at('09:20') },
      { t: 'unlock', at: at('09:23') },
    ])
    expect(stretchesOf(a, at('09:30')).map((x) => [x.cat, x.end - x.start])).toEqual([
      ['code', 20],
      ['away', 3],
      ['code', 7],
    ])
  })

  it('paused: nothing is recorded, and Hasu says so', () => {
    const a = feed([
      { t: 'app', at: at('09:00'), app: 'Code' },
      { t: 'pause', at: at('09:10') },
      { t: 'app', at: at('09:20'), app: 'Slack' },
    ])
    expect(a.paused).toBe(true)
    expect(stretchesOf(a, at('09:30'))).toEqual([{ start: at('09:00'), end: at('09:10'), app: 'Code', cat: 'code' }])
  })
})

describe('time Hasu did not hear is not counted (T23)', () => {
  // The tracker sends idle every 5 to 10 s. When those stop (Hasu quit, restarted, or showed
  // the mock Monday), Hasu does not know what you did, so the gap is neither work nor a break.
  const beat = (from: string, to: string, app = 'Code'): ActivityEvent[] => {
    const out: ActivityEvent[] = [{ t: 'app', at: at(from), app }]
    for (let m = at(from); m <= at(to); m++) out.push({ t: 'idle', at: m, seconds: 0 })
    return out
  }

  it('the open stretch ends where Hasu stopped hearing, and the next beat starts a new one', () => {
    const a = feed([...beat('09:00', '09:30'), { t: 'idle', at: at('14:00'), seconds: 3 }, ...beat('14:01', '14:10').slice(1)])
    expect(stretchesOf(a, at('14:10')).map((x) => [x.app, x.start, x.end])).toEqual([
      ['Code', at('09:00'), at('09:30')],
      ['Code', at('14:00'), at('14:10')],
    ])
    expect(runOf(a, at('14:10'))).toBe(10)
    expect(statsOf(a, 0, at('14:10'))).toMatchObject({ active: 40, away: 0, longest: 30 })
  })

  it('before the first beat comes back, the gap is not counted either', () => {
    const a = feed(beat('09:00', '09:30'))
    expect(runOf(a, at('14:00'))).toBe(0)
    expect(statsOf(a, 0, at('14:00')).active).toBe(30)
    expect(runOf(a, at('09:31'))).toBe(31)
  })

  it('no false "no break" signal after a gap', () => {
    const a = feed([...beat('09:00', '10:00'), ...beat('14:00', '14:05', 'Slack')])
    expect(runOf(a, at('14:05'))).toBe(5)
  })

  it('the TEST scenes, which send no beats, still count the open stretch', () => {
    const a = feed([
      { t: 'app', at: at('13:45'), app: 'Code' },
      { t: 'app', at: at('15:49'), app: 'Slack' },
    ])
    expect(runOf(a, at('15:50'))).toBe(125)
  })

  it('pause and resume keep hearing', () => {
    const a = feed([...beat('09:00', '09:10'), { t: 'pause', at: at('09:10') }, { t: 'idle', at: at('09:30'), seconds: 0 }, { t: 'resume', at: at('09:30') }, { t: 'idle', at: at('09:31'), seconds: 0 }])
    expect(stretchesOf(a, at('09:31')).map((x) => [x.start, x.end])).toEqual([
      [at('09:00'), at('09:10')],
      [at('09:30'), at('09:31')],
    ])
  })

  it('sleep stays away: no beats while the Mac sleeps, and wake ends the away', () => {
    const a = feed([...beat('11:30', '12:00'), { t: 'sleep', at: at('12:00') }, { t: 'wake', at: at('13:00') }, ...beat('13:01', '13:10').slice(1)])
    expect(stretchesOf(a, at('13:10')).map((x) => [x.cat, x.start, x.end])).toEqual([
      ['code', at('11:30'), at('12:00')],
      ['away', at('12:00'), at('13:00')],
      ['code', at('13:00'), at('13:10')],
    ])
    expect(statsOf(a, 0, at('13:10')).away).toBe(60)
  })

  it('locked, then Hasu quit: the first input after the gap brings you back', () => {
    const a = feed([...beat('11:30', '12:00'), { t: 'lock', at: at('12:00') }, { t: 'idle', at: at('13:00'), seconds: 2 }, ...beat('13:01', '13:05').slice(1)])
    expect(stretchesOf(a, at('13:05')).map((x) => x.cat)).toEqual(['code', 'away', 'code'])
    expect(runOf(a, at('13:05'))).toBeCloseTo(5 + 2 / 60)
  })

  it('while asleep, the open away is still away', () => {
    const a = feed([...beat('11:30', '12:00'), { t: 'sleep', at: at('12:00') }])
    expect(stretchesOf(a, at('12:40')).at(-1)).toEqual({ start: at('12:00'), end: at('12:40'), cat: 'away' })
  })

  it('the first event after a gap can be an app change', () => {
    const a = feed([...beat('09:00', '09:30'), { t: 'app', at: at('14:00'), app: 'Slack' }, ...beat('14:01', '14:05', 'Slack').slice(1)])
    expect(stretchesOf(a, at('14:05')).map((x) => [x.app, x.start, x.end])).toEqual([
      ['Code', at('09:00'), at('09:30')],
      ['Slack', at('14:00'), at('14:05')],
    ])
  })

  it('a day saved before Hasu kept beats is heard up to the time it was saved', () => {
    const legacy = { ...feed([{ t: 'app', at: at('09:00'), app: 'Code' }]) }
    const s = { ...initialState(at('09:30')), real: true, activity: legacy }
    const back = restore(serialize(s, new Date(2026, 10, 30, 9, 30)), new Date(2026, 10, 30, 14, 0))
    expect(back.activity.heard).toBe(at('09:30'))
    expect(runOf(back.activity, at('14:00'))).toBe(0)
  })

  it('no activity signal from old stretches while Hasu is not hearing', () => {
    // In Focus block 1 (09:10), 16 of the last 20 min in Slack: drift, but only while hearing.
    const s = { ...initialState(at('09:36')), learned: {}, patterns: [], activity: feed([...beat('09:12', '09:16'), ...beat('09:20', '09:36', 'Slack')]) }
    expect(activityRules(s).map((r) => r.key)).toContain('nudge-drift-' + s.blocks.find((b) => b.kind === 'focus')!.id)
    expect(activityRules({ ...s, now: at('09:40') })).toEqual([])
  })

  it('the brief does not describe now while Hasu is not hearing', () => {
    const s = { ...initialState(at('14:00')), activity: feed(beat('09:00', '09:30')) }
    expect(brief(s)).not.toContain('since the last break')
  })
})

describe('statsOf: one range of the day', () => {
  const a = feed([
    { t: 'app', at: at('09:00'), app: 'Code' },
    { t: 'app', at: at('09:40'), app: 'Slack' },
    { t: 'app', at: at('09:45'), app: 'Code' },
    { t: 'lock', at: at('10:00') },
    { t: 'unlock', at: at('10:20') },
  ])

  it('minutes per kind, away, switches and the longest run without a break', () => {
    const x = statsOf(a, at('09:00'), at('10:30'))
    expect(x.byCat).toEqual({ code: 65, talk: 5 })
    expect(x.away).toBe(20)
    expect(x.active).toBe(70)
    expect(x.switches).toBe(2)
    expect(x.longest).toBe(60)
    expect(x.deep).toBe(65)
  })

  it('clips to the range', () => {
    expect(statsOf(a, at('09:30'), at('09:50')).byCat).toEqual({ code: 15, talk: 5 })
  })

  it('runOf: the current run, since the last time away', () => {
    expect(runOf(a, at('10:30'))).toBe(10)
    expect(runOf(feed([{ t: 'lock', at: at('10:30') }], a), at('10:40'))).toBe(0)
  })
})

describe('the day, for memory and for Close', () => {
  const s = {
    ...initialState(at('11:00')),
    activity: feed([
      { t: 'app', at: at('09:10'), app: 'Code' },
      { t: 'app', at: at('10:10'), app: 'Slack' },
      { t: 'app', at: at('10:40'), app: 'Mail' },
    ]),
  }

  it('summaryOf: planned focus that has passed, and the deep minutes in it', () => {
    expect(summaryOf(s)).toMatchObject({ focusPlanned: 90, focusDeep: 60, active: 110 })
  })

  it('activityLine: plain totals, no score', () => {
    expect(activityLine(s)).toBe('At the computer 1 h 50 min. Code 1 h, messages 50 min. Longest without a break 1 h 50 min.')
  })

  it('no line before any activity', () => {
    expect(activityLine(initialState(at('11:00')))).toBeUndefined()
  })
})

describe('Hasu uses it at Open and Close', () => {
  it('Open says the real rate after the day opens, not in the one-question version', () => {
    const s = { ...initialState(at('07:10')), focusRate: { per60: 38, days: 5 }, patterns: [], today: { one: 'Review PR #482' } }
    expect(openedLine(s)).toContain('focus blocks gave you about 38 of every 60 min')
  })

  it('Close shows the totals line', () => {
    const s = { ...initialState(at('21:30')), activity: feed([{ t: 'app', at: at('09:10'), app: 'Code' }, { t: 'lock', at: at('10:10') }]) }
    const card = closeSteps(s).flatMap((x) => (x.type === 'card' && x.card.kind === 'wins' ? [x.card] : []))[0]
    expect(card.activity).toBe('At the computer 1 h. Code 1 h. Longest without a break 1 h.')
  })

  it('the brief gives the model totals and the current app kind, never app names', () => {
    const s = { ...initialState(at('09:40')), activity: feed([{ t: 'app', at: at('09:10'), app: 'Code' }, { t: 'app', at: at('09:30'), app: 'Slack' }]) }
    const b = brief(s)
    expect(b).toContain('Activity today: at the computer 30 min, code 20 min, messages 10 min. Now: messages for 10 min, 30 min since the last break.')
    expect(b).not.toContain('Slack')
  })
})

describe('changed in chat', () => {
  const run = (s: State, text: string) => {
    const steps = conventions(text, s) ?? []
    for (const x of steps) if (x.type === 'do') s = reduce(s, x.action)
    return { s, said: steps.flatMap((x) => (x.type === 'say' && typeof x.text === 'string' ? [x.text] : [])) }
  }
  const base = { ...initialState(at('09:00')), activity: feed([{ t: 'app', at: at('08:50'), app: 'Code' }]) }

  it('pause and resume tracking', () => {
    const p = run(base, 'pause tracking')
    expect(p.s.activity.paused).toBe(true)
    expect(p.said[0]).toBe('Tracking paused. Nothing is recorded until you say "resume tracking".')
    expect(run(p.s, 'resume tracking').s.activity.paused).toBe(false)
  })

  it('where did my time go', () => {
    expect(run(base, 'where did my time go?').said).toEqual(['At the computer 10 min. Code 10 min. Longest without a break 10 min.'])
  })

  it('an app rule, and a private app', () => {
    const a = run(base, 'count Figma as code')
    expect(categoryOf(a.s.activity, 'Figma')).toBe('code')
    expect(a.said).toEqual(['From now on, Figma counts as code.'])
    const b = run(base, 'WhatsApp is private')
    expect(categoryOf(b.s.activity, 'WhatsApp')).toBe('private')
    expect(b.said).toEqual(['From now on, WhatsApp is private: counted, never named.'])
  })

  it('the rules last into the next day, the stretches do not', () => {
    const a = run(base, 'count Figma as code').s
    const next = restore(serialize({ ...a, real: true }, new Date(2026, 10, 30, 21)), new Date(2026, 11, 1, 8))
    expect(next.activity.apps).toEqual({ Figma: 'code' })
    expect(next.activity.stretches).toEqual([])
  })
})

describe('a pattern from activity', () => {
  it('days with many app switches, against overthinking', () => {
    const p = patternsOf(seedHistory(new Date(2026, 10, 30))).find((x) => x.id === 'switches-overthink')
    expect(p?.text).toMatch(/^On the \d+ workdays with 10 or more app switches an hour, overthinking came up on \d+\. On the other \d+, on \d+\.$/)
  })
})

describe('planning from real numbers', () => {
  const day = (date: string, focusPlanned: number, focusDeep: number): DayRecord => ({
    date,
    weekday: 'Monday',
    habits: {},
    wins: [],
    breadcrumb: null,
    closed: true,
    activity: { focusPlanned, focusDeep, active: 300, switches: 40, longest: 70 },
  })

  it('focusRate: deep minutes per planned hour, over the last 5 days with focus', () => {
    const j = [day('2026-11-20', 0, 0), day('2026-11-23', 240, 150), day('2026-11-24', 240, 130), day('2026-11-25', 180, 120)]
    expect(focusRate(j)).toEqual({ per60: 36, days: 3 })
    expect(focusRate(j.slice(0, 3))).toBeNull()
  })

  it('planLine: the rate, and what it means for today', () => {
    const s = { ...initialState(at('07:10')), focusRate: { per60: 38, days: 5 } }
    expect(planLine(s)).toBe('Over your last 5 workdays, focus blocks gave you about 38 of every 60 min. Today has 5 h of focus blocks: expect about 3 h 10 min.')
    expect(planLine(initialState(at('07:10'), { real: true }))).toBeUndefined()
  })
})
