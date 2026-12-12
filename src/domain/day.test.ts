import { describe, expect, it } from 'vitest'
import { dayFor, freeDay, schoolDay } from './day'
import { DEFAULT_PLAN } from './settings'
import { at } from './time'
import type { Block, DayPlan } from './types'

const span = (bs: Block[], id: string) => {
  const b = bs.find((x) => x.id === id)
  return b && `${b.start}-${b.end}`
}
const plan = (p: Partial<DayPlan>): DayPlan => ({ ...DEFAULT_PLAN, ...p })
/** No gap and no overlap from 00:00 to 24:00. */
const whole = (bs: Block[]) => bs.every((b, i) => b.end > b.start && (i === 0 ? b.start === 0 : bs[i - 1].end === b.start)) && bs.at(-1)!.end === at('24:00')

describe('the day plan from your settings (T36)', () => {
  it('the defaults make the day it always was', () => {
    const d = schoolDay(DEFAULT_PLAN)
    expect(span(d, 'quiet-am')).toBe(`0-${at('07:00')}`)
    expect(span(d, 'morning')).toBe(`${at('07:00')}-${at('08:15')}`)
    expect(span(d, 'pickup')).toBe(`${at('16:15')}-${at('16:45')}`)
    expect(d.find((b) => b.id === 'pickup')?.hint).toBe('school gate at 16:30')
    expect(span(d, 'evening')).toBe(`${at('20:30')}-${at('21:30')}`)
    expect(span(d, 'shutdown')).toBe(`${at('21:30')}-${at('22:00')}`)
    expect(whole(d)).toBe(true)
    const f = freeDay(DEFAULT_PLAN)
    expect(span(f, 'quiet-am')).toBe(`0-${at('07:30')}`)
    expect(whole(f)).toBe(true)
  })

  it('workdays choose which dates are school days', () => {
    const sat = new Date(2026, 10, 28)
    const mon = new Date(2026, 10, 30)
    expect(dayFor(mon, DEFAULT_PLAN).some((b) => b.id === 'school')).toBe(true)
    expect(dayFor(sat, DEFAULT_PLAN).some((b) => b.id === 'school')).toBe(false)
    const p = plan({ workdays: [6] })
    expect(dayFor(sat, p).some((b) => b.id === 'school')).toBe(true)
    expect(dayFor(mon, p).some((b) => b.id === 'school')).toBe(false)
  })

  it('pickup moves the pickup block, the end of focus 3 and the start of home', () => {
    const d = schoolDay(plan({ pickup: at('17:15') }))
    expect(span(d, 'pickup')).toBe(`${at('17:00')}-${at('17:30')}`)
    expect(d.find((b) => b.id === 'focus3')?.end).toBe(at('17:00'))
    expect(d.find((b) => b.id === 'home')?.start).toBe(at('17:30'))
    expect(d.find((b) => b.id === 'pickup')?.hint).toBe('school gate at 17:15')
    expect(whole(d)).toBe(true)
  })

  it('open the day is when quiet hours end; free days start 30 min later, as before', () => {
    const d = schoolDay(plan({ openAt: at('06:00') }))
    expect(span(d, 'quiet-am')).toBe(`0-${at('06:00')}`)
    expect(span(d, 'morning')).toBe(`${at('06:00')}-${at('08:15')}`)
    expect(span(freeDay(plan({ openAt: at('06:00') })), 'quiet-am')).toBe(`0-${at('06:30')}`)
  })

  it('close the day moves "Shut down the day" and quiet hours after it', () => {
    const late = schoolDay(plan({ closeAt: at('23:00') }))
    expect(span(late, 'evening')).toBe(`${at('20:30')}-${at('23:00')}`)
    expect(span(late, 'shutdown')).toBe(`${at('23:00')}-${at('23:30')}`)
    expect(span(late, 'quiet-pm')).toBe(`${at('23:30')}-${at('24:00')}`)
    expect(whole(late)).toBe(true)
    // Right after bedtime: no evening of your own is left.
    const early = freeDay(plan({ closeAt: at('20:30') }))
    expect(early.some((b) => b.id === 'evening')).toBe(false)
    expect(span(early, 'shutdown')).toBe(`${at('20:30')}-${at('21:00')}`)
    expect(whole(early)).toBe(true)
  })
})
