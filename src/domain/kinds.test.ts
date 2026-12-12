import { describe, expect, it } from 'vitest'
import { focusSummary, rules, scenes } from '../mock/script'
import { initialState, reduce } from './machine'
import { noticeAllowed, noticeOf, settled } from './notice'
import { settingsSaid } from './said'
import { DEFAULT_SETTINGS, noticesFrom, settingsOf } from './settings'
import { nudgeSteps } from './signals'
import { at } from './time'
import type { Message, NoticeKind, State, Step } from './types'

// T39: show or off per kind of notice (L38). Reminders you set have no kind: they always come.
const on = { on: true, breakAfter: 120, workEnd: 1080 }
const msg = (id: string, more: Partial<Message> = {}): Message => ({ id, at: 900, from: 'hasu', urgent: true, text: 'Leave now.', ...more })
const day = (notices: State['notices'], ...messages: Message[]): State => ({ ...initialState(), notices, messages })
const rulesOf = (s: State) => rules(s).flatMap((r) => r.steps)
const about = (steps: Step[]) => steps.flatMap((x) => (x.type === 'say' || x.type === 'card') && x.urgent ? [x.about] : [])

describe('the kinds of notice in the settings file', () => {
  it('noticesOff keeps only known kinds, once each, in a fixed order; none by default', () => {
    expect(DEFAULT_SETTINGS.noticesOff).toEqual([])
    expect(settingsOf({ noticesOff: ['dayEnd', 'leave', 'dayEnd', 'all', 3] }).noticesOff).toEqual(['leave', 'dayEnd'])
    expect(settingsOf({ noticesOff: 'breaks' }).noticesOff).toEqual([])
  })

  it('the panel gets them as `off`, only when some are off', () => {
    expect(noticesFrom(DEFAULT_SETTINGS)).toEqual(on)
    expect(noticesFrom({ ...DEFAULT_SETTINGS, noticesOff: ['breaks'] })).toEqual({ ...on, off: ['breaks'] })
  })
})

describe('a kind turned off waits in Hasu', () => {
  it('its card or line never comes as a notice; the other kinds still do', () => {
    const off = { ...on, off: ['breaks'] as NoticeKind[] }
    expect(noticeOf(day(off, msg('a', { about: 'breaks', text: 'Lunch.' })))).toBeUndefined()
    expect(noticeOf(day(off, msg('a', { about: 'leave' })))?.id).toBe('a')
    // A reminder you set has no kind: it always comes while notices are on.
    expect(noticeOf(day(off, msg('a', { text: 'Reminder: call the dentist.' })))?.id).toBe('a')
  })

  it('the newest one you allow comes, not one of a kind you turned off', () => {
    const off = { ...on, off: ['breaks'] as NoticeKind[] }
    expect(noticeOf(day(off, msg('a', { about: 'leave' }), msg('b', { about: 'breaks', text: 'Lunch.' })))?.id).toBe('a')
  })

  it('turned back on, a kind held back while off does not come late', () => {
    let s = day({ ...on, off: ['breaks'] }, msg('a', { about: 'breaks', text: 'Lunch.' }))
    s = reduce(s, { type: 'notices', notices: on })
    expect(noticeOf(s)).toBeUndefined()
    s = reduce(s, { type: 'post', message: msg('b', { about: 'breaks', text: 'Block done.' }) })
    expect(noticeOf(s)?.id).toBe('b')
  })

  it('one that was replaced by a newer notice does not come back when that kind is turned off (review R3-002)', () => {
    let s = day(on, msg('a', { about: 'leave' }), msg('b', { about: 'breaks', text: 'Lunch.' }))
    expect(noticeOf(s)?.id).toBe('b')
    s = reduce(s, { type: 'notices', notices: { ...on, off: ['breaks'] } })
    expect(noticeOf(s)).toBeUndefined()
    // The one on screen stays when another kind is turned off.
    const kept = reduce(day(on, msg('a', { about: 'leave' })), { type: 'notices', notices: { ...on, off: ['breaks'] } })
    expect(noticeOf(kept)?.id).toBe('a')
  })

  it('settled keeps what still has its turn: one set aside for Later, one being typed, a card settling on screen (review round 2)', () => {
    const card = { kind: 'nudge', id: 'n1', signal: 'hyperfocus', action: 'stand', why: 'x', status: 'done' } as const
    const s = day(
      on,
      msg('later', { later: { until: 600, times: 1 } }),
      msg('typing', { streaming: true }),
      msg('settling', { text: undefined, card }),
      msg('old', { about: 'leave' }),
    )
    const left = settled({ ...s, now: 900 }).filter((m) => !m.noticed).map((m) => m.id)
    expect(left).toEqual(['later', 'typing', 'settling'])
  })

  it('a damaged saved `off` is read as none, never thrown on', () => {
    expect(noticeAllowed(day({ ...on, off: 5 as never }), 'leave')).toBe(true)
    expect(noticeOf(day({ ...on, off: {} as never }, msg('a', { about: 'leave' })))?.id).toBe('a')
  })

  it('a day saved before T39 has no `off`: every kind comes', () => {
    expect(noticeAllowed(day(on), 'breaks')).toBe(true)
    expect(noticeAllowed(day({ ...on, on: false }), 'leave')).toBe(false)
    expect(noticeAllowed(day({ ...on, off: ['dayEnd'] }), undefined)).toBe(true)
  })
})

describe('every urgent card and line says which kind it is', () => {
  it('leaving: the school run, pickup, a meeting soon', () => {
    for (const id of ['leave-t10', 'leave-now', 'brief', 'pickup-t20', 'pickup-t10', 'pickup-now']) {
      const e = scenes.find((x) => x.id === id)!
      const s = { ...initialState(at('08:00')), now: typeof e.at === 'number' ? e.at : e.at(initialState()) }
      expect([id, ...new Set(about(e.steps(s)))]).toEqual([id, 'leave'])
    }
  })

  it('on a real day, leaving comes 10 minutes before and at the time, pickup also 20 minutes before; no meeting (S3, review R3-001)', () => {
    const s = { ...initialState(at('07:00')), real: true }
    const lead = scenes
      .filter((e) => !e.mock && (!e.needs || s.blocks.some((b) => b.id === e.needs)))
      .flatMap((e) => {
        const when = typeof e.at === 'number' ? e.at : e.at(s)
        if (!about(e.steps({ ...s, now: when })).includes('leave')) return []
        const block = s.blocks.find((b) => b.id === e.needs)!
        return [`${block.id} ${block.start - when}`]
      })
    expect(lead.sort()).toEqual(['pickup 0', 'pickup 10', 'pickup 20', 'school 0', 'school 10'])
  })

  it('breaks: lunch, a block done, a long stretch, focus going to messages', () => {
    expect(about(scenes.find((x) => x.id === 'lunch')!.steps(initialState(at('12:45'))))).toEqual(['breaks'])
    const s = { ...initialState(at('10:30')), focus: { blockId: 'focus1', startedAt: at('09:10'), endsAt: at('10:30') } }
    expect(about(focusSummary(s))).toContain('breaks')
    expect(about(nudgeSteps(initialState(at('14:00')), 'hyperfocus', { why: 'x' }))).toEqual(['breaks'])
    expect(about(nudgeSteps(initialState(at('09:40')), 'drift', { why: 'x' }))).toEqual(['breaks'])
  })

  it('the end of the day: focus after work ends, bedtime', () => {
    expect(about(nudgeSteps(initialState(at('18:30')), 'late', { why: 'x' }))).toEqual(['dayEnd'])
    expect(about(scenes.find((x) => x.id === 'bedtime')!.steps(initialState(at('19:30'))))).toEqual(['dayEnd'])
  })

  it('a reminder you set has no kind', () => {
    const s = { ...initialState(at('10:00')), reminders: [{ id: 'r1', at: at('10:00'), text: 'call the dentist', done: false }] }
    expect(about(rulesOf(s))).toEqual([undefined])
  })
})

describe('said in chat, as in the window', () => {
  const D = DEFAULT_SETTINGS
  it('one kind off, and on again', () => {
    expect(settingsSaid('no notices for breaks', D)).toEqual({ settings: { ...D, noticesOff: ['breaks'] }, said: 'No notices for breaks now. They wait in Hasu.' })
    expect(settingsSaid('Turn off notices for leaving.', D)?.settings?.noticesOff).toEqual(['leave'])
    expect(settingsSaid('no bedtime notices', D)?.settings?.noticesOff).toEqual(['dayEnd'])
    const off = { ...D, noticesOff: ['breaks' as const] }
    expect(settingsSaid('notices for breaks on', off)).toEqual({ settings: { ...D, noticesOff: [] }, said: 'Notices for breaks are on.' })
    expect(settingsSaid('break notices on', off)?.settings?.noticesOff).toEqual([])
    expect(settingsSaid('turn on the end of the day notices', { ...D, noticesOff: ['dayEnd'] })?.settings?.noticesOff).toEqual([])
  })

  it('only one kind', () => {
    expect(settingsSaid('only tell me when it is time to leave', D)).toEqual({
      settings: { ...D, noticesOff: ['breaks', 'dayEnd'] },
      said: 'Notices only for leaving. Breaks and the end of the day wait in Hasu.',
    })
  })

  it('all notices off and on, and which ones come', () => {
    expect(settingsSaid('notices off', D)).toEqual({ settings: { ...D, notices: 'off' }, said: 'Notices are off. Every card waits in Hasu until you open it.' })
    expect(settingsSaid('no notices', D)?.settings?.notices).toBe('off')
    expect(settingsSaid('notices on', { ...D, notices: 'off' })?.settings?.notices).toBe('urgent')
    expect(settingsSaid('which notices', { ...D, noticesOff: ['dayEnd'] })?.said).toBe(
      'Notices come for leaving and breaks, not for the end of the day. Reminders you set always come. In quiet hours, notices for leaving and breaks wait in Hasu.',
    )
    expect(settingsSaid('my notices', { ...D, notices: 'off' })?.said).toBe('Notices are off. Every card waits in Hasu until you open it.')
  })

  it('a kind turned on while all notices are off says so', () => {
    expect(settingsSaid('notices for breaks', { ...D, notices: 'off', noticesOff: ['breaks'] })?.said).toBe(
      'Notices for breaks are on. All notices are off now: say "notices on" to get them.',
    )
  })
})
