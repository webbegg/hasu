import { describe, expect, it } from 'vitest'
import { initialState, reduce } from './machine'
import { canDismiss, LATER_MAX, LATER_REFUSED, laterRefusal, laterSlot, needsYou, stackLabel, stackOf } from './selectors'
import { nudgeSteps } from './signals'
import { at } from './time'
import type { Card, Message, State } from './types'

const choice = (id: string): Card => ({ kind: 'choice', id, question: `Pick ${id}`, options: [{ id: 'a', label: 'A' }] })
const approval = (id: string): Card => ({ kind: 'approval', id, service: 'slack', verb: 'Send', title: `Reply ${id}`, to: 'Ana', body: 'Hi', status: 'open' })
const transition = (id: string, t: string): Card => ({ kind: 'transition', id, title: `Leave ${id}`, at: at(t), breadcrumb: '', status: 'open' })

const day = (cards: Card[], now = '10:00'): State => {
  const s = initialState(at(now))
  const messages: Message[] = cards.map((card, i) => ({ id: `m${i}`, at: at(now) - cards.length + i, from: 'hasu', card }))
  return { ...s, messages }
}
const ids = (s: State) => stackOf(s).map((c) => c.id)

describe('stackOf: waiting cards, most urgent on top, by rule', () => {
  it('the newest first', () => {
    expect(ids(day([choice('a'), approval('b'), choice('c')]))).toEqual(['c', 'b', 'a'])
  })

  it('a card with a time comes first, the soonest first', () => {
    expect(ids(day([transition('late', '16:15'), choice('a'), transition('soon', '12:00'), approval('b')]))).toEqual(['soon', 'late', 'b', 'a'])
  })

  it('only waiting cards: answered, settled and held ones are left out', () => {
    const s = day([choice('a'), { ...approval('sent'), status: 'sent' } as Card, choice('b')])
    s.messages[0] = { ...s.messages[0], card: { ...choice('a'), chosen: 'a' } as Card }
    s.messages.push({ id: 'h', at: at('10:00'), from: 'hasu', card: choice('held'), held: true })
    expect(ids(s)).toEqual(['b'])
  })

  it('dismiss takes a card out of the stack, and Undo brings it back', () => {
    const s = reduce(day([choice('a'), choice('b')]), { type: 'dismiss', cardId: 'b' })
    expect(ids(s)).toEqual(['a'])
    expect(needsYou(s)).toBe(1)
    expect(s.messages[1].dismissed).toBe(at('10:00'))
    expect(ids(reduce(s, { type: 'undismiss', cardId: 'b' }))).toEqual(['b', 'a'])
  })

  it('Later hides a card until its time, then it is back', () => {
    let s = reduce(day([choice('a'), choice('b')]), { type: 'later', cardId: 'b', until: at('10:40') })
    expect(ids(s)).toEqual(['a'])
    s = reduce(s, { type: 'tick', now: at('10:40') })
    expect(ids(s)).toEqual(['b', 'a'])
  })

  it('Open and Close the day cannot be dismissed: they stay until done', () => {
    const wins = { kind: 'wins', id: 'wins', wins: [], parked: [], tomorrow: '', habits: [], status: 'open' } as Card
    const s = reduce(day([wins, choice('a')]), { type: 'dismiss', cardId: 'wins' })
    expect(s.messages[0].dismissed).toBeUndefined()
    expect(canDismiss(wins)).toBe(false)
    expect(canDismiss(choice('a'))).toBe(true)
  })

  it('Undo does not bring back a nudge when another one is open now', () => {
    const nudge = (id: string): Card => ({ kind: 'nudge', id, signal: 'coffee', action: 'water', why: 'x', status: 'open' })
    let s = reduce(day([nudge('n1')]), { type: 'dismiss', cardId: 'n1' })
    s = { ...s, messages: [...s.messages, { id: 'm9', at: s.now, from: 'hasu', card: nudge('n2') }] }
    s = reduce(s, { type: 'undismiss', cardId: 'n1' })
    expect(s.messages[0].dismissed).toBe(at('10:00'))
  })

  it('Later is refused in the past, and past the end of the day', () => {
    const s = day([choice('a')], '23:30')
    expect(reduce(s, { type: 'later', cardId: 'a', until: at('23:00') })).toBe(s)
    expect(laterSlot({ ...s, blocks: [] }, choice('a'))).toBeNull()
  })

  it('Later at most 2 times: then it is do it or drop it', () => {
    let s = day([choice('a')])
    for (let i = 0; i < 3; i++) s = reduce(reduce(s, { type: 'later', cardId: 'a', until: s.now + 10 }), { type: 'tick', now: s.now + 10 })
    expect(LATER_MAX).toBe(2)
    expect(s.messages[0].later?.times).toBe(2)
    expect(ids(s)).toEqual(['a'])
  })

  it('the Later time comes from the day: the end of this block, else the next one, else in 1 h', () => {
    const s = day([], '09:30')
    const block = s.blocks.find((b) => s.now >= b.start && s.now < b.end)!
    expect(laterSlot(s)).toBe(block.end)
    const late = { ...s, now: block.end - 5 }
    const next = s.blocks.find((b) => b.start === block.end)!
    expect(laterSlot(late)).toBe(next.end)
    expect(laterSlot({ ...s, blocks: [] })).toBe(at('10:30'))
  })

  it('a card with its own time comes back 5 min before it, or Later is not offered', () => {
    const s = day([], '09:30')
    expect(laterSlot(s, transition('t', '10:00'))).toBe(at('09:55'))
    expect(laterSlot({ ...s, now: at('09:54') }, transition('t', '10:00'))).toBeNull()
    expect(laterSlot(s, choice('c'))).toBe(laterSlot(s))
  })

  it('when Later is not offered, the line says which reason holds (S3)', () => {
    const s = day([], '09:30')
    expect(laterRefusal(s, transition('t', '10:00'))).toBeNull()
    expect(laterRefusal({ ...s, now: at('09:54') }, transition('t', '10:00'))).toBe('close')
    expect(laterRefusal({ ...s, blocks: [], now: at('23:30') }, choice('a'))).toBe('dayEnd')
    // Past the end of the day comes first, even for a card with its own time close by.
    expect(laterRefusal({ ...s, blocks: [], now: at('23:30') }, transition('t', '23:35'))).toBe('dayEnd')
    // The boundary: a card 10 minutes away can go to 5 minutes before it; 9 minutes away cannot.
    expect(laterRefusal({ ...s, now: at('09:50') }, transition('t', '10:00'))).toBeNull()
    expect(laterRefusal({ ...s, now: at('09:51') }, transition('t', '10:00'))).toBe('close')
    // A card whose time already went by is not "within 10 minutes" (review R3-002).
    expect(laterRefusal({ ...s, now: at('10:01') }, transition('t', '10:00'))).toBe('past')
    expect(LATER_REFUSED.past).toBe('Its time went by. Do it or dismiss it.')
    expect(LATER_REFUSED.close).toBe('It is within 10 minutes. Do it or dismiss it.')
    expect(LATER_REFUSED.dayEnd).toBe('The day ends before Later. Do it or dismiss it.')
  })

  it('a dismissed nudge does not stop the next one', () => {
    const nudge: Card = { kind: 'nudge', id: 'nudge-coffee', signal: 'coffee', action: 'water', why: 'x', status: 'open' }
    const s = { ...day([nudge]), learned: {}, patterns: [] }
    expect(nudgeSteps(s, 'overthink')).toEqual([])
    expect(nudgeSteps(reduce(s, { type: 'dismiss', cardId: 'nudge-coffee' }), 'overthink').length).toBeGreaterThan(0)
  })

  it('the label says how many and the next time', () => {
    expect(stackLabel(day([choice('a'), transition('t', '16:15'), choice('b')]))).toBe('3 waiting · next at 16:15')
    expect(stackLabel(day([choice('a'), choice('b')]))).toBe('2 waiting')
  })
})
