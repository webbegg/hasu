import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CardView, MemoryRow } from './Cards'
import type { Card } from '../domain/types'

const card: Card = {
  kind: 'memory',
  id: 'mem',
  title: 'About "tokens"',
  more: 0,
  items: [
    { id: 'p', source: 'insight', text: '3 coffees came with bad sleep' },
    { id: 'i1', source: 'idea', text: 'Tokens RFC: semantic layer first', when: '9 days ago' },
    { id: 'i2', source: 'idea', text: '', forgotten: true },
  ],
}

describe('the memory card (T38)', () => {
  it('shows each row with its own Forget, a forgotten row without its text, and what stays', () => {
    const html = renderToStaticMarkup(<CardView card={card} act={() => {}} now={600} />)
    expect(html.match(/>Forget</g)).toHaveLength(2)
    expect(html).toContain('aria-label="Forget: Tokens RFC: semantic layer first"')
    expect(html).toContain('Kept pattern')
    expect(html).toContain('Forgotten')
    expect(html).toContain('Forget deletes a note, with its parked copy, or stops a kept pattern. Lines from earlier today still have it until the day ends.')
  })

  it('one tap asks first: Forget for good, or Keep, since it cannot be undone (review R4-001)', () => {
    const row = { id: 'i1', source: 'idea' as const, text: 'Tokens RFC: semantic layer first', when: '9 days ago' }
    const html = renderToStaticMarkup(<MemoryRow item={row} n={0} asking onAsk={() => {}} onForget={() => {}} onKeep={() => {}} />)
    expect(html).toContain('Forget this for good?')
    expect(html).toMatch(/>Forget<.*>Keep</)
  })
})
