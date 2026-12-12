import { describe, expect, it } from 'vitest'
import { conventions, react, reply } from '../mock/assistant'
import { brief } from '../brain/wire'
import { insightLine, keptLines, patternsOf, proposal } from './insights'
import { seedHistory, type DayRecord } from './journal'
import { realDay, restore } from './live'
import { initialState, reduce } from './machine'
import { closeSteps, openedLine } from './rituals'
import { findCard } from './selectors'
import { at } from './time'
import type { Card, State, Step } from './types'

/** Consecutive days from 2026-11-01, one per entry. */
const journal = (days: Partial<DayRecord>[]): DayRecord[] =>
  days.map((d, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, weekday: 'Monday', habits: {}, wins: [], breadcrumb: null, closed: true, ...d }))

/** 10 days: walked on the even ones, never overthinking then; overthinking on every other day. */
const walks = journal(Array.from({ length: 10 }, (_, i) => ({ habits: (i % 2 === 0 ? { move: 30 } : { overthink: 3 }) as Record<string, number> })))

const said = (steps: Step[]) => steps.flatMap((x) => (x.type === 'say' || (x.type === 'card' && x.text) ? [x.text as string] : []))
const apply = (s: State, steps: Step[]) => {
  for (const x of steps) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card } })
  }
  return s
}
const tap = (s: State, cardId: string, action: Parameters<typeof react>[1]) => {
  const next = reduce(s, { type: 'card', cardId, action })
  return { s: next, steps: react(cardId, action, next) }
}
const insightCard = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'insight' ? [x.card] : []))[0]

/** The mock Monday at 21:30 with its Close card waiting. */
const atClose = (easy = false): State => {
  let s = apply(initialState(at('21:30')), closeSteps(initialState(at('21:30'))))
  if (easy) s = reduce(s, { type: 'card', cardId: 'wins', action: { type: 'easy' } })
  return s
}

describe('patternsOf: what Hasu learns from the journal, as day counts', () => {
  it('finds that overthinking came up less on walk days, with its evidence', () => {
    const [p] = patternsOf(walks)
    expect(p.id).toBe('walk-overthink')
    expect(p.text).toBe('On the 5 days you walked, overthinking came up on 0. On the 5 days you did not, on 5.')
    expect(p.short).toBe('on days you walked, overthinking came up less')
  })

  it('needs at least 7 days, and at least 3 days on each side', () => {
    expect(patternsOf(walks.slice(0, 6))).toEqual([])
    const fewWalks = journal(Array.from({ length: 10 }, (_, i) => ({ habits: (i < 2 ? { move: 30 } : { overthink: 3 }) as Record<string, number> })))
    expect(patternsOf(fewWalks).map((p) => p.id)).not.toContain('walk-overthink')
  })

  it('ignores a small difference', () => {
    const flat = journal(Array.from({ length: 10 }, (_, i) => ({ habits: { ...(i % 2 === 0 ? { move: 30 } : {}), overthink: 2 } as Record<string, number> })))
    expect(patternsOf(flat).map((p) => p.id)).not.toContain('walk-overthink')
  })

  it('looks at the next day only when it is the next date', () => {
    const gaps = walks.map((d, i) => ({ ...d, date: `2026-11-${String(i * 2 + 1).padStart(2, '0')}`, energy: (i % 2 === 1 ? 3 : 1) as 1 | 3 }))
    expect(patternsOf(gaps).map((p) => p.id)).not.toContain('walk-energy')
  })

  it('the mock history has something to propose', () => {
    expect(patternsOf(seedHistory(new Date(2026, 10, 30))).length).toBeGreaterThan(0)
  })
})

describe('Close the day proposes one insight', () => {
  it('after closing, one card with the pattern and its evidence', () => {
    const { steps } = tap(atClose(), 'wins', { type: 'close' })
    const card = insightCard(steps)
    expect(card).toMatchObject({ kind: 'insight', status: 'open' })
    expect(card && 'text' in card && card.text).toMatch(/\d+ days?/)
    expect(said(steps)[0]).toMatch(/^Day closed\. One thing from your last \d+ days\.$/)
  })

  it('never after the one-question Close', () => {
    let s = atClose(true)
    const { steps } = tap(s, 'wins', { type: 'pick', value: 'mood:2' })
    s = apply(s, steps)
    expect(insightCard(steps)).toBeUndefined()
    expect(said(steps)).toEqual(['Day closed. See you tomorrow.'])
  })

  it('Keep saves it, Drop saves that too, and neither comes back', () => {
    const { s: closed, steps } = tap(atClose(), 'wins', { type: 'close' })
    let s = apply(closed, steps)
    const card = insightCard(steps) as Extract<Card, { kind: 'insight' }>
    const kept = tap(s, card.id, { type: 'accept' })
    expect(kept.s.insights[card.patternId]).toMatchObject({ status: 'kept', short: card.short })
    expect(findCard(kept.s, card.id)).toMatchObject({ status: 'kept' })
    expect(said(kept.steps)[0]).toMatch(/^Kept\./)
    expect(proposal(kept.s)?.id).not.toBe(card.patternId)

    s = apply(closed, steps)
    const dropped = tap(s, card.id, { type: 'cancel' })
    expect(dropped.s.insights[card.patternId]).toBe('rejected')
    expect(proposal(dropped.s)?.id).not.toBe(card.patternId)
  })

  it('nothing to propose when every pattern is decided', () => {
    const s = initialState(at('21:30'))
    const all = Object.fromEntries(s.patterns.map((p) => [p.id, 'rejected' as const]))
    expect(proposal({ ...s, insights: all })).toBeUndefined()
  })
})

describe('Kept insights steer the day', () => {
  const kept = (s: State, ...ids: string[]): State => ({ ...s, patterns: patternsOf(walks).concat(s.patterns), insights: Object.fromEntries(ids.map((id) => [id, 'kept' as const])) })

  it('Open adds the one that applies today', () => {
    // No focus rate here: that line is tested with activity.
    const s = kept({ ...initialState(at('09:00')), focusRate: undefined }, 'walk-overthink')
    expect(openedLine({ ...s, today: { one: 'Tokens RFC' } })).toBe(
      'Day open. The one thing: Tokens RFC. From what you kept: on days you walked, overthinking came up less. Nothing else needs you now.',
    )
  })

  it('Open adds nothing when nothing is kept', () => {
    expect(openedLine({ ...initialState(at('09:00')), focusRate: undefined, insights: {}, today: { one: 'Tokens RFC' } })).toBe('Day open. The one thing: Tokens RFC. Nothing else needs you now.')
  })

  it('a kept insight that needs a condition applies only then', () => {
    const s = { ...initialState(at('09:00')), patterns: [{ id: 'sleep-one', text: '…', short: 'after bad sleep, the one thing got done less often. Keep it small', strength: 0.5, days: 21 }], insights: { 'sleep-one': 'kept' as const } }
    expect(insightLine({ ...s, today: { sleep: 3 } })).toBeUndefined()
    expect(insightLine({ ...s, today: { sleep: 1 } })).toBe('From what you kept: after bad sleep, the one thing got done less often. Keep it small.')
  })

  it('the 3rd coffee reply reads the kept coffee insight', () => {
    let s: State = {
      ...initialState(at('11:00')),
      patterns: [{ id: 'coffee-sleep', text: '…', short: 'after 3 or more coffees, you slept worse', strength: 0.4, days: 21 }],
      insights: { 'coffee-sleep': 'kept' },
    }
    s = apply(s, conventions('2 coffees', s)!)
    const third = conventions('coffee', s)!
    expect(said(third).join(' ')).toContain('You kept this: after 3 or more coffees, you slept worse.')
  })

  it('"what have you learned" lists what you kept', () => {
    const s = kept(initialState(at('11:00')), 'walk-overthink')
    expect(said(reply('what have you learned?', s))).toEqual(['You kept 1: on days you walked, overthinking came up less.'])
    expect(said(reply('what have you learned', { ...s, insights: {} }))[0]).toMatch(/^Nothing kept yet\./)
    expect(keptLines(s)).toEqual(['on days you walked, overthinking came up less'])
  })

  it('the Claude brain reads them too', () => {
    expect(brief(kept(initialState(at('11:00')), 'walk-overthink'))).toContain('Kept insights:\n- on days you walked, overthinking came up less')
  })
})

describe('Memory: patterns come from the journal, choices last across days', () => {
  it('a real day gets patterns from its journal and carries your choices', () => {
    const d = new Date(2026, 10, 12, 8, 0)
    const s = restore(null, d, walks)
    expect(s.patterns.map((p) => p.id)).toContain('walk-overthink')
    expect(realDay(d, { insights: { 'walk-overthink': 'kept' } }).insights).toEqual({ 'walk-overthink': 'kept' })
  })
})
