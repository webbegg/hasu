import { describe, expect, it } from 'vitest'
import { initialState, reduce } from './machine'
import { currentBlock, nextBlock, needsYou, minutesLeft } from './selectors'
import { at } from './time'
import type { Card, Message, State } from './types'

const hasu = (id: string, card?: Card, text = 'hi'): Message => ({ id, at: at('09:00'), from: 'hasu', text, card })

const withCard = (card: Card, s: State = initialState()): State => reduce(s, { type: 'post', message: hasu(card.id, card) })

describe('parked thoughts (T37)', () => {
  it('one can be removed by its id; the rest stay in order', () => {
    let s = reduce(initialState(), { type: 'park', id: 'p1', text: 'call the bank' })
    s = reduce(s, { type: 'park', id: 'p2', text: 'buy glue' })
    s = reduce(s, { type: 'park', id: 'p3', text: 'Nico shoes' })
    expect(reduce(s, { type: 'unpark', id: 'p2' }).parked.map((p) => p.text)).toEqual(['call the bank', 'Nico shoes'])
    expect(reduce(s, { type: 'unpark', id: 'nope' })).toBe(s)
  })
})

describe('time', () => {
  it('parses HH:MM into minutes', () => {
    expect(at('07:15')).toBe(435)
  })
})

describe('selectors', () => {
  it('finds the current and next block by clock', () => {
    const s = reduce(initialState(), { type: 'tick', now: at('09:30') })
    expect(currentBlock(s)?.kind).toBe('focus')
    expect(nextBlock(s)?.start).toBe(currentBlock(s)?.end)
    expect(minutesLeft(s)).toBe(at('10:40') - at('09:30'))
  })

  it('counts open decision cards as needing you', () => {
    const s = withCard({ kind: 'choice', id: 'c1', question: 'A or B?', options: [{ id: 'a', label: 'A' }] })
    expect(needsYou(s)).toBe(1)
    const answered = reduce(s, { type: 'card', cardId: 'c1', action: { type: 'choose', optionId: 'a' } })
    expect(needsYou(answered)).toBe(0)
  })
})

describe('messages', () => {
  it('queues what you send while Hasu works, and releases it after', () => {
    let s = reduce(initialState(), { type: 'agent', status: 'working', activity: 'Reading' })
    s = reduce(s, { type: 'send', id: 'u1', text: 'also check CI' })
    expect(s.messages.at(-1)?.queued).toBe(true)
    s = reduce(s, { type: 'unqueue' })
    expect(s.messages.at(-1)?.queued).toBe(false)
  })

  it('a burst typed while Hasu works keeps Queued on each line until its own answer starts (T38)', () => {
    let s = reduce(initialState(), { type: 'agent', status: 'working', activity: 'Reading' })
    s = reduce(s, { type: 'send', id: 'u1', text: 'also check CI' })
    s = reduce(s, { type: 'send', id: 'u2', text: 'and the flaky test' })
    s = reduce(s, { type: 'unqueue', id: 'u1' })
    expect(s.messages.filter((m) => m.queued).map((m) => m.id)).toEqual(['u2'])
  })

  it('streams text into a message', () => {
    let s = reduce(initialState(), { type: 'post', message: { ...hasu('k1'), text: '', streaming: true } })
    s = reduce(s, { type: 'stream', id: 'k1', text: 'Morning.', done: true })
    expect(s.messages.at(-1)).toMatchObject({ text: 'Morning.', streaming: false })
  })
})

describe('focus shield', () => {
  it('holds Hasu messages during focus and releases them at the end', () => {
    let s = reduce(initialState(), { type: 'tick', now: at('09:15') })
    s = reduce(s, { type: 'focusStart', blockId: currentBlock(s)!.id })
    expect(s.overlay).toBe('focus')
    s = reduce(s, { type: 'post', message: hasu('k1') })
    expect(s.messages.at(-1)?.held).toBe(true)
    s = reduce(s, { type: 'focusEnd' })
    expect(s.overlay).toBe('none')
    expect(s.messages.some((m) => m.held)).toBe(false)
  })
})

describe('cards', () => {
  it('marks a checklist done when every item is crossed off', () => {
    let s = withCard({
      kind: 'checklist',
      id: 'm',
      title: 'Morning',
      due: at('08:15'),
      status: 'open',
      items: [
        { id: 'a', label: 'Breakfast', done: false },
        { id: 'b', label: 'Shoes', done: false },
      ],
    })
    s = reduce(s, { type: 'card', cardId: 'm', action: { type: 'toggle', itemId: 'a' } })
    expect(needsYou(s)).toBe(1)
    s = reduce(s, { type: 'card', cardId: 'm', action: { type: 'toggle', itemId: 'b' } })
    const card = s.messages.at(-1)?.card
    expect(card?.kind === 'checklist' && card.status).toBe('done')
  })

  it('accepting the plan names the focus blocks after its items', () => {
    let s = withCard({
      kind: 'plan',
      id: 'p',
      title: "Today's 3",
      status: 'open',
      items: [
        { id: '1', label: 'Review PR #482', detail: 'checkout' },
        { id: '2', label: 'Fix cart.spec.ts', detail: 'flaky' },
        { id: '3', label: 'Tokens RFC', detail: 'draft' },
      ],
    })
    s = reduce(s, { type: 'card', cardId: 'p', action: { type: 'accept' } })
    const focus = s.blocks.filter((b) => b.kind === 'focus').map((b) => b.title)
    expect(focus).toEqual(['Review PR #482', 'Fix cart.spec.ts', 'Tokens RFC'])
  })

  it('swap cycles a plan item to its alternate', () => {
    let s = withCard({
      kind: 'plan',
      id: 'p',
      title: "Today's 3",
      status: 'open',
      items: [{ id: '1', label: 'A', detail: 'a', alternates: [{ label: 'B', detail: 'b' }] }],
    })
    s = reduce(s, { type: 'card', cardId: 'p', action: { type: 'swap', itemId: '1' } })
    const card = s.messages.at(-1)?.card
    expect(card?.kind === 'plan' && card.items[0]).toMatchObject({ label: 'B', alternates: [{ label: 'A' }] })
  })

  it('an approval goes open → sending → sent and counts as a win', () => {
    let s = withCard({
      kind: 'approval',
      id: 'ap',
      service: 'slack',
      verb: 'Send',
      title: 'Reply to Sam',
      to: '#design-system',
      body: 'Yes',
      status: 'open',
    })
    s = reduce(s, { type: 'card', cardId: 'ap', action: { type: 'approve' } })
    expect(needsYou(s)).toBe(0)
    s = reduce(s, { type: 'card', cardId: 'ap', action: { type: 'sent' } })
    const card = s.messages.at(-1)?.card
    expect(card?.kind === 'approval' && card.status).toBe('sent')
    expect(s.wins).toContain('Reply to Sam')
  })

  it('saving a transition breadcrumb keeps it for later', () => {
    let s = withCard({ kind: 'transition', id: 't', title: 'Pickup', at: at('16:30'), breadcrumb: 'PR #482, comment 3', status: 'open' })
    s = reduce(s, { type: 'card', cardId: 't', action: { type: 'save' } })
    expect(s.breadcrumb).toBe('PR #482, comment 3')
  })
})

describe('conventions', () => {
  it('an unfinished routine closes at its deadline, and a transition saves its breadcrumb itself', () => {
    let s = withCard({
      kind: 'checklist',
      id: 'm',
      title: 'Morning',
      due: at('08:15'),
      status: 'open',
      items: [{ id: 'a', label: 'Shoes', done: false }],
    })
    s = reduce(s, { type: 'post', message: hasu('t', { kind: 'transition', id: 't', title: 'Leave', at: at('08:20'), breadcrumb: 'PR #482', status: 'open' }) })
    s = reduce(s, { type: 'tick', now: at('08:15') })
    expect(s.messages.find((m) => m.card?.id === 'm')?.card).toMatchObject({ status: 'lapsed' })
    expect(needsYou(s)).toBe(1)
    s = reduce(s, { type: 'tick', now: at('08:20') })
    expect(s.messages.find((m) => m.card?.id === 't')?.card).toMatchObject({ status: 'saved' })
    expect(s.breadcrumb).toBe('PR #482')
  })

  it('moving a block keeps its length and stays in the day order', () => {
    const s0 = initialState()
    const pickup = s0.blocks.find((b) => b.id === 'pickup')!
    const s = reduce(s0, { type: 'moveBlock', id: 'pickup', start: at('17:00') })
    const moved = s.blocks.find((b) => b.id === 'pickup')!
    expect(moved.start).toBe(at('17:00'))
    expect(moved.end - moved.start).toBe(pickup.end - pickup.start)
    const starts = s.blocks.map((b) => b.start)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
  })
})
