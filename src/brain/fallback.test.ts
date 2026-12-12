import { describe, expect, it } from 'vitest'
import type { Step } from '../domain/types'
import { fromRules } from './fallback'

describe('when Claude does not answer (T37, S18)', () => {
  it("says why in one quiet line on the rules' first reply", () => {
    const steps: Step[] = [{ type: 'think', activity: 'Reading', ms: 100 }, { type: 'say', text: 'Parked.' }, { type: 'say', text: 'More.' }]
    const out = fromRules(steps, 'Claude did not answer.')
    expect(out[1]).toEqual({ type: 'say', text: 'Parked.', aside: "Claude did not answer. This reply is from Hasu's rules." })
    expect(out[2]).toEqual({ type: 'say', text: 'More.' })
  })

  it('names the Mac being offline when it is', () => {
    const out = fromRules([{ type: 'say', text: 'Parked.' }], 'The Mac is offline.')
    expect(out[0]).toMatchObject({ aside: "The Mac is offline. This reply is from Hasu's rules." })
  })

  it('names a usage limit with its reset', () => {
    const out = fromRules([{ type: 'say', text: 'Parked.' }], "Claude's limit resets at 14:00.")
    expect(out[0]).toMatchObject({ aside: "Claude's limit resets at 14:00. This reply is from Hasu's rules." })
  })

  it('adds the line itself when the rules only act', () => {
    const out = fromRules([{ type: 'do', action: { type: 'sound', on: false } }], 'Claude is signed out.')
    expect(out).toHaveLength(2)
    expect(out[1]).toEqual({ type: 'say', text: "Claude is signed out. This reply is from Hasu's rules." })
  })
})
