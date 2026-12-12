import { describe, expect, it } from 'vitest'
import { conventions } from '../mock/assistant'
import { rules } from '../mock/script'
import { chipsFor } from './chips'
import { initialState, reduce } from './machine'
import { noticeOf } from './notice'
import { afterTick } from './pause'
import { pausedNow as held } from './selectors'
import { at } from './time'
import type { Action, Message, State, Step } from './types'

// T39, S18: one pause until a time holds notices, tracking and the day's cards together (L38).
const play = (s: State, steps: Step[] | null): { s: State; said: string[] } => {
  const said: string[] = []
  for (const x of steps ?? []) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'say') said.push(typeof x.text === 'string' ? x.text : x.text(s))
  }
  return { s, said }
}
const say = (s: State, text: string) => play(s, conventions(text, s))
const real = (now = '10:00'): State => ({ ...initialState(at(now)), real: true })
const tick = (s: State, t: string) => reduce(s, { type: 'tick', now: at(t) } as Action)
const urgent: Message = { id: 'u', at: at('10:05'), from: 'hasu', urgent: true, about: 'leave', text: 'Leave now.' }

describe('pause until a time', () => {
  it('"pause until 14:00" holds everything and says until when', () => {
    const { s, said } = say(real(), 'Pause until 14:00.')
    expect(s.pause).toEqual({ until: at('14:00'), tracking: true })
    expect(s.activity.paused).toBe(true)
    expect(held(s)).toBe(true)
    expect(said).toEqual(['Paused until 14:00. No notices, no tracking, and the day\'s cards wait. Say "resume" to start sooner.'])
  })

  it('for a while: "pause for 30 min", "pause everything for 1 h"', () => {
    expect(say(real(), 'pause for 30 min').s.pause?.until).toBe(at('10:30'))
    expect(say(real(), 'pause everything for 1 h').s.pause?.until).toBe(at('11:00'))
    expect(say(real(), 'pause for 2 hours').s.pause?.until).toBe(at('12:00'))
  })

  it('a time that has passed, or past midnight, changes nothing', () => {
    const passed = say(real(), 'pause until 09:00')
    expect(passed.s.pause).toBeUndefined()
    expect(passed.said).toEqual(['09:00 has passed. Say a later time, like "pause until 11:00".'])
    expect(say(real('23:30'), 'pause for 2 h').s.pause).toBeUndefined()
    // "pause tracking" stays what it was.
    expect(say(real(), 'pause tracking').s.pause).toBeUndefined()
  })

  it('no notice while paused, and what came meanwhile does not come late (review R3-003); a new one after does', () => {
    const { s } = say(real(), 'pause until 11:00')
    const posted = reduce(s, { type: 'post', message: urgent })
    expect(noticeOf(posted)).toBeUndefined()
    const after = tick(posted, '11:00')
    expect(noticeOf(after)).toBeUndefined()
    expect(noticeOf(reduce(say(posted, 'resume').s, { type: 'tick', now: at('10:10') }))).toBeUndefined()
    expect(noticeOf(reduce(after, { type: 'post', message: { ...urgent, id: 'v', at: at('11:00') } }))?.id).toBe('v')
  })

  it('one you set aside for Later during the pause still comes back after it (review round 2)', () => {
    const p = say(real(), 'pause until 11:00').s
    const later = reduce(p, { type: 'post', message: { ...urgent, later: { until: at('10:30'), times: 1 } } })
    expect(noticeOf(tick(later, '11:00'))?.id).toBe('u')
  })

  it('a second pause moves the end, and tracking still starts again at it (review R3-001)', () => {
    const twice = say(say(real(), 'pause until 11:00').s, 'pause until 12:00').s
    expect(twice.pause).toEqual({ until: at('12:00'), tracking: true })
    expect(tick(twice, '12:00').activity.paused).toBe(false)
  })

  it('tracking you pause or resume yourself inside the pause stays as you left it', () => {
    let s = say(real(), 'pause until 11:00').s
    s = say(say(s, 'resume tracking').s, 'pause tracking').s
    expect(tick(s, '11:00').activity.paused).toBe(true)
  })

  it('the day\'s rules wait: no Open, no signals; a reminder you set still comes', () => {
    let s = say(real('10:00'), 'pause until 11:00').s
    s = { ...s, reminders: [{ id: 'r1', at: at('10:00'), text: 'call the dentist', done: false }] }
    const keys = rules(s).map((r) => r.key)
    expect(keys).toEqual(['reminder:r1'])
  })

  it('at the time, all of it resumes; tracking only if the pause stopped it', () => {
    const s = tick(say(real(), 'pause until 11:00').s, '11:00')
    expect(s.pause).toBeUndefined()
    expect(s.activity.paused).toBe(false)
    expect(held(s)).toBe(false)
    const before = say(real(), 'pause tracking').s
    const after = tick(say(before, 'pause until 11:00').s, '11:00')
    expect(after.pause).toBeUndefined()
    expect(after.activity.paused).toBe(true)
  })

  it('"resume" sooner, with a Resume chip under the pause line', () => {
    const p = say(real(), 'pause until 14:00').s
    const withLine = reduce(p, { type: 'post', message: { id: 'k', at: p.now, from: 'hasu', text: 'Paused until 14:00. No notices, no tracking, and the day\'s cards wait. Say "resume" to start sooner.' } })
    expect(chipsFor(withLine)).toEqual(['Resume'])
    const r = say(p, 'Resume')
    expect(r.s.pause).toBeUndefined()
    expect(r.s.activity.paused).toBe(false)
    expect(r.said).toEqual(["Resumed. Notices, tracking and the day's cards are on again."])
    const kept = say(say(say(real(), 'pause tracking').s, 'pause until 14:00').s, 'resume')
    expect(kept.said).toEqual(["Resumed. Notices and the day's cards are on again. Tracking stays paused."])
    // Tracking you turned on yourself inside the pause is simply on.
    const yours = say(say(say(real(), 'pause tracking').s, 'pause until 14:00').s, 'resume tracking').s
    expect(say(yours, 'resume').said).toEqual(["Resumed. Notices and the day's cards are on again."])
    expect(say(real(), 'resume').said).toEqual(['Nothing is paused.'])
  })

  it('each tick: the day\'s scenes wait inside the pause, and are caught up once after it', () => {
    const p = say(real(), 'pause until 11:00').s
    expect(afterTick(false, undefined, p)).toEqual({ held: true })
    // At its time: one line, then the catch-up.
    const end = tick(p, '11:00')
    expect(afterTick(true, p.pause, end)).toEqual({ held: false, catchUp: true, line: "Resumed at 11:00. Notices, tracking and the day's cards are on again." })
    // By "resume": the chat already said it.
    const r = say(p, 'resume').s
    expect(afterTick(true, undefined, r)).toEqual({ held: false, catchUp: true })
    // No pause: scenes as they come due.
    expect(afterTick(false, undefined, real())).toEqual({ held: false, catchUp: false })
  })

  it('a damaged saved pause holds nothing', () => {
    expect(held({ ...real(), pause: 'x' as unknown as State['pause'] })).toBe(false)
    expect(held({ ...real(), pause: { until: 1e9, tracking: true } })).toBe(false)
    expect(held({ ...real(), pause: { until: NaN, tracking: true } })).toBe(false)
  })
})
