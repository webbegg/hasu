import { describe, expect, it } from 'vitest'
import { initialState } from '../domain/machine'
import { at } from '../domain/time'
import type { Block, Card, Step } from '../domain/types'
import { unsourced } from './numbers'
import { toSteps } from './wire'

const blocks: Block[] = [
  { id: 'meet', kind: 'meeting', title: 'Sync', start: at('13:00'), end: at('14:00') },
  { id: 'focus2', kind: 'focus', title: 'Focus block 2', start: at('14:00'), end: at('15:30') },
  { id: 'pick', kind: 'transition', title: 'Pickup', start: at('15:30'), end: at('17:00') },
]
const s = initialState(at('14:05'), { blocks })
let n = 0
const uid = (p: string) => `${p}${n++}`
const sayOf = (steps: Step[] | null) => steps?.find((x) => x.type === 'say')
const cardOf = (steps: Step[] | null) => (steps?.find((x) => x.type === 'card') as { card: Card } | undefined)?.card

describe('unsourced tokens (S15, F80)', () => {
  it('reads H:MM as HH:MM and matches whole tokens', () => {
    expect(unsourced('At 9:30.', ['from 09:30'], ['time'])).toEqual([])
    expect(unsourced('At 9:30.', ['from 19:30'], ['time'])).toEqual(['09:30'])
  })

  it('does not satisfy a "3" with "13:00"', () => {
    expect(unsourced('You walked 3 times.', ['Sync at 13:00'], ['number'])).toEqual(['3'])
    expect(unsourced('You walked 3 times.', ['walked 3 times on Friday'], ['number'])).toEqual([])
  })

  it('does not read the digits of a time as numbers', () => {
    expect(unsourced('At 14:25.', ['14:25'], ['time', 'number'])).toEqual([])
  })

  it('checks only the kinds asked for', () => {
    expect(unsourced('2 h left until 18:00.', [''], ['time'])).toEqual(['18:00'])
  })
})

describe('toSteps keeps facts to what the model was given (S15, D8)', () => {
  it('drops a card note with an unsourced number, and keeps the card', () => {
    const steps = toSteps({ say: 'Here is your afternoon.', ops: [], card: { title: 'Afternoon', rows: [{ text: 'Rest' }, { text: 'Walk' }], note: 'You walked 4 times last week.' } }, s, uid, 'plan my afternoon')
    expect(cardOf(steps)).toBeDefined()
    expect(cardOf(steps)).not.toHaveProperty('note')
  })

  it('keeps a card note whose time comes from the brief', () => {
    const steps = toSteps({ say: 'Here is your afternoon.', ops: [], card: { title: 'Afternoon', rows: [{ text: 'Rest' }, { text: 'Walk' }], note: 'Pickup is at 15:30.' } }, s, uid, 'plan my afternoon')
    expect(cardOf(steps)).toHaveProperty('note', 'Pickup is at 15:30.')
  })

  it('returns null for a say time that is in no source', () => {
    expect(toSteps({ say: 'Your call is at 16:45.', ops: [] }, s, uid, 'when is my call?')).toBeNull()
  })

  it("passes a time from the user's message", () => {
    expect(sayOf(toSteps({ say: 'I will keep 16:45 in mind.', ops: [] }, s, uid, 'I have a call at 16:45'))).toBeDefined()
  })

  it("passes the moved block's new times", () => {
    const steps = toSteps({ say: 'Moved Focus block 2 to 15:00-16:30.', ops: [{ op: 'move', block: 'focus2', to: '15:00' }] }, s, uid, 'move focus 2 to 15:00')
    expect(sayOf(steps)).toMatchObject({ text: 'Moved Focus block 2 to 15:00-16:30.' })
  })

  it("passes a reminder time the model computed, after its op is checked", () => {
    const steps = toSteps({ say: 'At 14:25 I will remind you to stretch.', ops: [{ op: 'remind', text: 'Stretch', at: '14:25' }] }, s, uid, 'remind me in 20 minutes to stretch')
    expect(sayOf(steps)).toMatchObject({ text: 'At 14:25 I will remind you to stretch.' })
    expect(toSteps({ say: 'At 14:25 I will remind you to stretch.', ops: [{ op: 'remind', text: 'Stretch', at: 'soon' }] }, s, uid, 'remind me in 20 minutes to stretch')).toBeNull()
  })
})
