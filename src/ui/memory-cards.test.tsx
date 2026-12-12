import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Card } from '../domain/types'
import { CardView } from './Cards'

// Slice 4, memory care: the stale insight card (S20).
const html = (card: Card) => renderToStaticMarkup(<CardView card={card} act={() => {}} now={600} />)

describe('a kept insight that no longer shows (S20)', () => {
  const base: Card = { kind: 'insight', id: 'i', patternId: 'p', text: 'This no longer shows in your last 10 days: x.', short: 'x', status: 'open' }

  it('is titled "Something you kept", with Keep and Drop', () => {
    const out = html({ ...base, stale: true })
    expect(out).toContain('Something you kept')
    expect(out).not.toContain('Something in your days')
    expect(out).toContain('>Keep<')
    expect(out).toContain('>Drop<')
  })

  it('a proposal keeps its title', () => {
    expect(html(base)).toContain('Something in your days')
  })
})

describe('the one-time pause question on a signal card (S21)', () => {
  const card: Card = { kind: 'nudge', id: 'n', signal: 'break', action: 'stand', why: 'A focus block ended.', status: 'open' }

  it('with pause "ask": the line and Yes and No, beside Do, Skip and Not useful; no count', () => {
    const out = html({ ...card, pause: 'ask' })
    expect(out).toContain('Pause these cards for 14 days?')
    expect(out).toContain('>Yes<')
    expect(out).toContain('>No<')
    expect(out).toContain('Do it')
    expect(out).toContain('Not useful')
    expect(out).not.toMatch(/\b3\b/)
  })

  it('with "no" or none: no question', () => {
    expect(html({ ...card, pause: 'no' })).not.toContain('Pause these cards')
    expect(html(card)).not.toContain('Pause these cards')
  })
})
