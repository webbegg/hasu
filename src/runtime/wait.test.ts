import { describe, expect, it } from 'vitest'
import { at } from '../domain/time'
import { WAIT_MS, stoppedSteps, waitLine } from './wait'

describe('honest long waits (S19)', () => {
  const started = 1_000_000

  it('says nothing before 10 s', () => {
    expect(WAIT_MS).toBe(10_000)
    expect(waitLine(started, started + 9_999, at('10:42'))).toBe('')
  })

  it("from 10 s, names the minute the call started, in Hasu's clock", () => {
    expect(waitLine(started, started + 10_000, at('10:42'))).toBe('waiting for Claude since 10:42')
    expect(waitLine(started, started + 60_000, at('9:05'))).toBe('waiting for Claude since 09:05')
  })

  it('shows the line once the 10 s timer has fired, even if the wall clock reads a little less (R4-001)', () => {
    expect(waitLine(started, started + 9_990, at('10:42'), true)).toBe('waiting for Claude since 10:42')
    expect(waitLine(started, started + 9_990, at('10:42'), false)).toBe('')
  })

  it('settles a stopped call as one line, with no rules steps', () => {
    expect(stoppedSteps(at('10:43'))).toEqual([{ type: 'say', text: 'Stopped at 10:43. Nothing changed.' }])
  })
})
