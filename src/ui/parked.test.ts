import { describe, expect, it } from 'vitest'
import { parkedTakesEsc, pausePill } from './Dock'

describe('Esc and the parked list (review R4-002)', () => {
  it('the list takes Esc only when nothing is in front of it', () => {
    expect(parkedTakesEsc({ overlay: 'none', relief: null })).toBe(true)
    expect(parkedTakesEsc({ overlay: 'focus', relief: null })).toBe(false)
    expect(parkedTakesEsc({ overlay: 'none', relief: { step: 'name' } as never })).toBe(false)
  })
})

describe('the pause pill (T39)', () => {
  it('says until when, only while paused', () => {
    expect(pausePill({ now: 600, pause: { until: 840, tracking: true } })).toBe('Paused until 14:00')
    expect(pausePill({ now: 840, pause: { until: 840, tracking: true } })).toBeNull()
    expect(pausePill({ now: 600 })).toBeNull()
  })
})
