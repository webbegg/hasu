import { hhmm } from '../domain/time'
import type { Minute, Step } from '../domain/types'

/** After this long, the live line says how long Claude has been asked (S19). */
export const WAIT_MS = 10_000

/**
 * The wait text for a Claude call in flight: empty before 10 s, then the minute it started.
 * Wall-clock ms measure the 10 s; `startedAt` is Hasu's clock when the call started. `due` is the
 * 10 s timer having fired: a timer can fire a little before the wall clock reads 10 s (R4-001).
 */
export const waitLine = (startedMs: number, nowMs: number, startedAt: Minute, due = false): string =>
  !due && nowMs - startedMs < WAIT_MS ? '' : `waiting for Claude since ${hhmm(startedAt)}`

/** You pressed Stop: one line from Hasu, no rules answer, nothing done. */
export const stoppedSteps = (now: Minute): Step[] => [{ type: 'say', text: `Stopped at ${hhmm(now)}. Nothing changed.` }]
