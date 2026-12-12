import { hhmm } from './time'
import { pausedNow } from './selectors'
import type { Minute, State } from './types'

const LAST = 24 * 60 - 1

/** How tracking is when a pause ends: started again by it, left paused, or already on (you resumed it). */
export type TrackingAfter = 'restarts' | 'paused' | 'on'
export const trackingAfter = (pause: State['pause'], s: Pick<State, 'activity'>): TrackingAfter =>
  pause?.tracking ? 'restarts' : s.activity?.paused ? 'paused' : 'on'

/** What resumed, by "resume" or at the time (`at`). Tracking starts again only if the pause stopped it. */
export const resumedLine = (tracking: TrackingAfter, at?: Minute): string =>
  `Resumed${at === undefined ? '' : ` at ${hhmm(at)}`}. ${
    tracking === 'restarts'
      ? "Notices, tracking and the day's cards are on again."
      : `Notices and the day's cards are on again.${tracking === 'paused' ? ' Tracking stays paused.' : ''}`
  }`

/**
 * What a clock tick does with the day's scenes (T39): inside a pause they wait (`held`); the first
 * tick after it catches them up, as after Hasu was closed, with one line when the pause ended at its
 * time ("resume" already said so). `was`: paused at the last tick; `before`: the pause before this tick.
 */
export const afterTick = (
  was: boolean,
  before: State['pause'],
  s: Pick<State, 'pause' | 'now' | 'activity'>,
): { held: true } | { held: false; catchUp: boolean; line?: string } => {
  if (pausedNow(s)) return { held: true }
  if (!was) return { held: false, catchUp: false }
  const atTime = before && typeof before.until === 'number' && s.pause === undefined && s.now >= before.until
  return atTime ? { held: false, catchUp: true, line: resumedLine(before.tracking ? 'restarts' : trackingAfter(undefined, s), before.until) } : { held: false, catchUp: true }
}

/**
 * "pause until 14:00", "pause everything for 1 h" (T39): the minute the pause ends; a line to say
 * when it cannot be (a time passed, after midnight, not a time); null when it is not a pause.
 * The text is lower case, without the closing full stop. "pause tracking" is not this.
 */
export const pauseUntil = (text: string, now: Minute): Minute | string | null => {
  const at = /^pause(?: everything| all)? (?:until|till) (\d{1,2}):(\d{2})$/.exec(text)
  const span = /^pause(?: everything| all)? for (an hour|one hour|\d+ ?(?:h|hours?|min|minutes?))$/.exec(text)
  if (!at && !span) return null
  let until: number
  if (at) {
    const [h, m] = [Number(at[1]), Number(at[2])]
    if (h > 23 || m > 59) return 'That is not a time. Say it like "pause until 14:00".'
    until = h * 60 + m
    if (until <= now) return now + 60 <= LAST ? `${hhmm(until)} has passed. Say a later time, like "pause until ${hhmm(now + 60)}".` : `${hhmm(until)} has passed.`
  } else {
    const w = span![1]
    const n = /^(an|one) hour$/.test(w) ? 60 : parseInt(w, 10) * (/h/.test(w) ? 60 : 1)
    if (!n) return 'Say how long, like "pause for 30 min".'
    until = now + n
  }
  if (until > LAST) return 'A pause ends today, by 23:59. Say an earlier time.'
  return until
}
