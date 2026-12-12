import { persona } from './persona'
import { DEFAULT_PLAN } from './settings'
import { at, hhmm } from './time'
import type { Block, DayPlan } from './types'

/**
 * The shape of a day. This is the convention Hasu works from, set in Settings (Your day, T36):
 * when it opens and closes, and pickup. You can still change one day by asking ("move pickup
 * to 17:00").
 */

/** The evening: your time until Close, "Shut down the day", then quiet hours. */
const evening = (p: DayPlan): Block[] => [
  ...(p.closeAt > at('20:30') ? [{ id: 'evening', kind: 'home' as const, title: 'Your time', start: at('20:30'), end: p.closeAt }] : []),
  { id: 'shutdown', kind: 'shutdown', title: 'Shut down the day', start: p.closeAt, end: p.closeAt + 30 },
  { id: 'quiet-pm', kind: 'quiet', title: 'Quiet hours', start: p.closeAt + 30, end: at('24:00') },
]

export const schoolDay = (p: DayPlan = DEFAULT_PLAN): Block[] => [
  { id: 'quiet-am', kind: 'quiet', title: 'Quiet hours', start: 0, end: p.openAt },
  { id: 'morning', kind: 'routine', title: 'Morning routine', start: p.openAt, end: at('08:15'), hint: 'Leave at 08:15' },
  { id: 'school', kind: 'transition', title: 'School run', start: at('08:15'), end: at('08:45'), hint: 'Drop-off at 08:30' },
  { id: 'warmup', kind: 'shallow', title: 'Warm up', start: at('08:45'), end: at('09:10'), hint: "Coffee, then Today's 3" },
  { id: 'focus1', kind: 'focus', title: 'Focus block 1', start: at('09:10'), end: at('10:40') },
  { id: 'shallow1', kind: 'shallow', title: 'Messages and reviews', start: at('10:40'), end: at('11:30') },
  { id: 'sync', kind: 'meeting', title: 'Product sync', start: at('11:30'), end: at('12:00'), hint: 'Google Meet' },
  { id: 'focus2', kind: 'focus', title: 'Focus block 2', start: at('12:00'), end: at('13:00') },
  { id: 'lunch', kind: 'break', title: 'Lunch', start: at('13:00'), end: at('13:45'), hint: 'Away from the screen' },
  { id: 'focus3', kind: 'focus', title: 'Focus block 3', start: at('13:45'), end: p.pickup - 15 },
  { id: 'pickup', kind: 'transition', title: 'Pickup', start: p.pickup - 15, end: p.pickup + 15, hint: `${persona.school} at ${hhmm(p.pickup)}` },
  { id: 'home', kind: 'home', title: `Home with ${persona.kid}`, start: p.pickup + 15, end: at('19:30') },
  { id: 'bedtime', kind: 'routine', title: 'Bedtime routine', start: at('19:30'), end: at('20:30'), hint: 'Lights out at 20:30' },
  ...evening(p),
]

/** A free day: no school run, no work blocks, and it starts 30 min later. Bedtime still happens. */
export const freeDay = (p: DayPlan = DEFAULT_PLAN): Block[] => [
  { id: 'quiet-am', kind: 'quiet', title: 'Quiet hours', start: 0, end: p.openAt + 30 },
  { id: 'free', kind: 'home', title: `Free day with ${persona.kid}`, start: p.openAt + 30, end: at('19:30') },
  { id: 'bedtime', kind: 'routine', title: 'Bedtime routine', start: at('19:30'), end: at('20:30'), hint: 'Lights out at 20:30' },
  ...evening(p),
]

/** The plan for a date: your workdays are school days. */
export const dayFor = (d: Date, p: DayPlan = DEFAULT_PLAN): Block[] => (p.workdays.includes(d.getDay()) ? schoolDay(p) : freeDay(p))
