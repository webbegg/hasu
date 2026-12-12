import { describe, expect, it } from 'vitest'
import { initialState, reduce } from './machine'
import { noticeOf } from './notice'
import { at } from './time'
import type { Card, Message, State } from './types'

const nudge = (id: string, status: 'open' | 'asked' | 'done' | 'skipped' = 'open'): Card => ({
  kind: 'nudge',
  id,
  signal: 'hyperfocus',
  action: 'stand',
  why: '2 h 10 min at the computer with no break.',
  status,
})
const msg = (id: string, more: Partial<Message> = {}): Message => ({ id, at: 900, from: 'hasu', ...more })
const day = (...messages: Message[]): State => ({ ...initialState(), messages })

describe('noticeOf: the one message that comes to you as a notice while Hasu is hidden (T31)', () => {
  it('turned back on, a notice held back while off does not come late (T35)', () => {
    const off = { on: false, breakAfter: 120, workEnd: 1080 }
    let s: State = { ...day(msg('a', { urgent: true, text: 'Leave now. School at 16:30.' })), notices: off }
    s = reduce(s, { type: 'notices', notices: { ...off, on: true } })
    expect(noticeOf(s)).toBeUndefined()
    // A new one after it does come.
    s = reduce(s, { type: 'post', message: msg('b', { urgent: true, text: 'Pickup in 20 min.' }) })
    expect(noticeOf(s)?.id).toBe('b')
  })

  it('none with notices off (T35): it waits in Hasu', () => {
    const s = day(msg('a', { urgent: true, card: nudge('n1') }))
    expect(noticeOf({ ...s, notices: { on: false, breakAfter: 120, workEnd: 1080 } })).toBeUndefined()
    expect(noticeOf({ ...s, notices: { on: true, breakAfter: 120, workEnd: 1080 } })?.id).toBe('a')
  })

  it('none for an urgent nudge that passed (T41): it no longer waits', () => {
    const late: Card = { ...nudge('late'), signal: 'late', why: 'It is after 18:00 and focus is still on.' } as Card
    let s = reduce({ ...initialState(at('18:05')), messages: [] }, { type: 'post', message: { id: 'a', at: at('18:05'), from: 'hasu', urgent: true, about: 'dayEnd', card: late } })
    expect(noticeOf(s)?.id).toBe('a')
    s = reduce(s, { type: 'tick', now: s.messages[0].expires! })
    expect(s.messages[0].passed).toBeDefined()
    expect(noticeOf(s)).toBeUndefined()
  })

  it('an urgent card that waits for you, or an urgent line', () => {
    expect(noticeOf(day(msg('a', { urgent: true, card: nudge('n1') })))?.id).toBe('a')
    expect(noticeOf(day(msg('b', { urgent: true, text: 'Leave now. School at 16:30.' })))?.id).toBe('b')
  })

  it('never one that is not urgent, still being typed, or from you', () => {
    expect(noticeOf(day(msg('a', { card: nudge('n1') })))).toBeUndefined()
    expect(noticeOf(day(msg('a', { urgent: true, text: 'Leave', streaming: true })))).toBeUndefined()
    expect(noticeOf(day(msg('a', { from: 'you', urgent: true, text: 'hi' })))).toBeUndefined()
  })

  it('only the newest urgent one: an older one waits in Hasu instead', () => {
    const s = day(msg('a', { urgent: true, card: nudge('n1') }), msg('b', { text: 'Not urgent.' }), msg('c', { urgent: true, text: 'Leave now.' }))
    expect(noticeOf(s)?.id).toBe('c')
    expect(noticeOf(reduce(s, { type: 'noticed', id: 'c' }))).toBeUndefined()
  })

  it('once handled (answered, sent back, or seen in the open panel), it never comes again', () => {
    const s = day(msg('a', { urgent: true, card: nudge('n1') }))
    const after = reduce(s, { type: 'noticed', id: 'a' })
    expect(after.messages[0].noticed).toBe(true)
    expect(noticeOf(after)).toBeUndefined()
  })

  it('a card that no longer waits is not shown, unless it is the one on screen: that one settles in place', () => {
    const s = day(msg('a', { urgent: true, card: nudge('n1', 'skipped') }))
    expect(noticeOf(s)).toBeUndefined()
    expect(noticeOf(s, 'a')?.id).toBe('a')
  })

  it('a card you dismissed or put off for later is not shown', () => {
    expect(noticeOf(day(msg('a', { urgent: true, card: nudge('n1'), dismissed: 900 })))).toBeUndefined()
    expect(noticeOf({ ...day(msg('a', { urgent: true, card: nudge('n1'), later: { until: 960, times: 1 } })), now: 930 })).toBeUndefined()
  })
})
