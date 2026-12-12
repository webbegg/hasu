import { describe, expect, it } from 'vitest'
import { FINISH, finishOn, type Finish } from './finish'

/** The finish sound (T25, T42): only when your own answer or Later emptied what waits (review R3-002). */

const run = (tops: (string | undefined)[], forwardAt: Record<number, string> = {}) => {
  let f: Finish = FINISH
  const plays: number[] = []
  tops.forEach((top, i) => {
    if (forwardAt[i]) f = { ...f, forward: forwardAt[i] }
    const r = finishOn(f, top)
    f = r.f
    if (r.play) plays.push(i)
  })
  return plays
}

describe('finishOn', () => {
  it('plays once when the card you answered was the last one', () => {
    // X on top; you answer X (forward = X) and the home is empty.
    expect(run(['X', undefined, undefined], { 1: 'X' })).toEqual([1])
  })

  it('does not play when the last card left by itself (passed, expired, settled by time)', () => {
    expect(run(['X', undefined])).toEqual([])
  })

  it('does not play for a card you set to Later that comes back and then passes untouched', () => {
    // Later on X (forward = X) while Y waits, Y answered later; X back on top, then X passes.
    expect(run(['X', 'Y', undefined, 'X', undefined], { 1: 'X', 2: 'Y' })).toEqual([2])
  })

  it('a new top card forgets what you did to earlier ones', () => {
    expect(run(['X', 'Y', undefined], { 1: 'X' })).toEqual([])
  })

  it('never on the first empty home of the day', () => {
    expect(run([undefined, undefined])).toEqual([])
  })
})
