import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import type { Card, Message, State } from '../domain/types'
import { announceOf } from './announce'

/** S5: what the one Announcer says between two states. Rules, never the model. */

const monday = (now: string): State => initialState(at(now))
const post = (s: State, m: Omit<Message, 'at'> & { at?: number }): State => reduce(s, { type: 'post', message: { at: s.now, ...m } as Message })
const approval: Card = { kind: 'approval', id: 'a', title: 'Reply to Sam', body: 'Sure, 15:00 works.', status: 'open' } as Card
const choice: Card = { kind: 'choice', id: 'c', question: 'Which first?', options: [{ id: 'x', label: 'X' }] } as Card
const say = (id: string, text: string, o: Partial<Message> = {}) => ({ id, from: 'hasu' as const, text, ...o })

describe('announceOf', () => {
  it('a streamed reply speaks once, when it is complete', () => {
    const a = post(monday('10:00'), say('m', 'Moved', { streaming: true }))
    const b = { ...a, messages: a.messages.map((m) => ({ ...m, text: 'Moved Pickup to 17:00.', streaming: false })) }
    expect(announceOf(monday('10:00'), a)).toBe('')
    expect(announceOf(a, b)).toBe('Moved Pickup to 17:00.')
    expect(announceOf(b, b)).toBe('')
  })

  it('a reply posted whole speaks too (F87)', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    expect(announceOf(a, post(a, say('m', 'Noted.')))).toBe('Noted.')
  })

  it('your own message says nothing', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    expect(announceOf(a, post(a, { id: 'u', from: 'you', text: 'coffee' }))).toBe('')
  })

  it('a held message says nothing until it is released, then the newest of several speaks (F97)', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    const held = post(post(a, say('h1', 'One.', { held: true })), say('h2', 'Two.', { held: true }))
    expect(announceOf(a, held)).toBe('')
    const out = { ...held, messages: held.messages.map((m) => ({ ...m, held: false })) }
    expect(announceOf(held, out)).toBe('Two.')
  })

  it('a restart says nothing; from an empty day the first message speaks (F97, F101)', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    expect(announceOf(a, post(monday('10:00'), say('y', 'A new day.')))).toBe('')
    expect(announceOf(monday('10:00'), post(monday('10:00'), say('y', 'Hello.')))).toBe('Hello.')
  })

  it('a new top card: "Hasu asks: " and its label; a card changed in place says nothing', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    const b = post(a, { id: 'mc', from: 'hasu', card: approval })
    expect(announceOf(a, b)).toBe('Hasu asks: Reply to Sam')
    const changed = { ...b, messages: b.messages.map((m) => (m.card ? { ...m, card: { ...m.card, title: 'Reply to Sam now' } as Card } : m)) }
    expect(announceOf(b, changed)).toBe('')
  })

  it('a know card in the line slot speaks its label (review F114)', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    const brief = { kind: 'brief', id: 'b', title: 'Product sync', points: ['One'] } as unknown as Card
    expect(announceOf(a, post(a, { id: 'mb', from: 'hasu', card: brief }))).toBe('Hasu: Product sync')
  })

  it('a line and a card posted together: the line, then the card', () => {
    const a = post(monday('10:00'), say('x', 'First.'))
    const b = post(post(a, say('l', 'One thing.')), { id: 'mc', from: 'hasu', card: choice })
    expect(announceOf(a, b)).toBe('One thing. Hasu asks: Which first?')
  })

  it('a block change says "Now: " and the block; into no block, nothing (F88)', () => {
    const s = monday('10:00')
    const block = s.blocks.find((b) => b.start > s.now)!
    const next = { ...s, now: block.start }
    expect(announceOf(s, next)).toBe(`Now: ${block.title}`)
    const last = s.blocks.at(-1)!
    expect(announceOf({ ...s, now: last.start }, { ...s, now: last.end + 1 })).toBe('')
  })

  it('a minute tick says nothing', () => {
    const s = post(monday('10:00'), say('x', 'First.'))
    expect(announceOf(s, { ...s, now: s.now + 1 })).toBe('')
  })
})
