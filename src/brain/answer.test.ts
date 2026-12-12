import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { isOpen } from '../domain/selectors'
import { at } from '../domain/time'
import type { Card, Step } from '../domain/types'
import { answerCard } from './answer'
import { toSteps } from './wire'

const s = initialState(at('09:20'))
let n = 0
const uid = (p: string) => `${p}${n++}`
const cards = (steps: Step[] | null) => (steps ?? []).flatMap((x) => (x.type === 'card' ? [x.card] : []))

const saturday = {
  title: 'Saturday with Nico',
  rows: [
    { text: 'Park', meta: '10:00' },
    { text: 'Lunch at home', meta: '13:00' },
    { text: 'Rest, 1 hour', meta: '14:00' },
  ],
  note: 'The day after a walk, your energy was good on 11 of 11 days.',
  chips: ['Looks good', 'Less in it'],
}

describe('answerCard: the one card the model may compose', () => {
  it('keeps a valid card, trimmed to the house limits', () => {
    const c = answerCard(saturday, 'a1')
    expect(c).toEqual({ kind: 'answer', id: 'a1', status: 'open', ...saturday })
  })

  it('cuts to 6 rows and 4 chips, and drops empty ones', () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({ text: `Row ${i}` }))
    const c = answerCard({ rows: [{ text: ' ' }, ...rows], chips: ['a', 'b', 'c', 'd', 'e', ''] }, 'a2')
    expect(c?.rows).toHaveLength(6)
    expect(c?.rows[0].text).toBe('Row 0')
    expect(c?.chips).toEqual(['a', 'b', 'c', 'd'])
  })

  it('keeps the house voice: no exclamation marks, bounded text', () => {
    const c = answerCard({ title: 'Go!', rows: [{ text: 'x'.repeat(200) + '!' }, { text: 'Two' }] }, 'a3')
    expect(c?.title).toBe('Go')
    expect(c?.rows[0].text.length).toBeLessThanOrEqual(80)
    expect(c?.rows[0].text).not.toContain('!')
  })

  it('refuses a card with nothing to show: fewer than 2 rows and fewer than 2 chips', () => {
    expect(answerCard({ rows: [{ text: 'One' }] }, 'a4')).toBeNull()
    expect(answerCard({ chips: ['Only'] }, 'a5')).toBeNull()
    expect(answerCard('nope', 'a6')).toBeNull()
    expect(answerCard({ chips: ['Yes', 'No'] }, 'a7')).not.toBeNull()
  })
})

describe('toSteps: the card comes after the sentence', () => {
  it('adds an answer card when the model sends one', () => {
    const steps = toSteps({ say: 'Three things, with space between them.', ops: [], card: saturday }, s, uid)
    expect(steps?.map((x) => x.type)).toEqual(['say', 'card'])
    expect(cards(steps)[0]).toMatchObject({ kind: 'answer', title: 'Saturday with Nico' })
  })

  it('drops a bad card and keeps the sentence', () => {
    const steps = toSteps({ say: 'Here.', ops: [], card: { rows: [] } }, s, uid)
    expect(steps?.map((x) => x.type)).toEqual(['say'])
  })
})

describe('a tap settles the card', () => {
  const card = answerCard(saturday, 'a9') as Card
  const withCard = reduce(s, { type: 'post', message: { id: 'm', at: s.now, from: 'hasu', text: '', card } })

  it('is never an open loop', () => {
    expect(isOpen(card)).toBe(false)
  })

  it('records what you tapped, once', () => {
    const t = reduce(withCard, { type: 'card', cardId: 'a9', action: { type: 'tap', label: 'Less in it' } })
    const after = t.messages.find((m) => m.card?.id === 'a9')?.card
    expect(after).toMatchObject({ status: 'done', picked: 'Less in it' })
    const again = reduce(t, { type: 'card', cardId: 'a9', action: { type: 'tap', label: 'Looks good' } })
    expect(again.messages.find((m) => m.card?.id === 'a9')?.card).toMatchObject({ picked: 'Less in it' })
  })
})
