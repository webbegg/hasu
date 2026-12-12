import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { react } from '../mock/assistant'
import { rememberSteps } from './ideas'
import { closeInsightSteps, freshen, insightLine, isKept, keptLines, keptOf, MIN_DAYS } from './insights'
import { envelopeOf } from './inbox'
import { initialState, reduce } from './machine'
import { closeSteps } from './rituals'
import { at } from './time'
import type { Card, KeptInsight, State, Step } from './types'

// S20: a kept insight the journal no longer shows is offered once at Close, instead of vanishing.
const said = (steps: Step[]) => steps.flatMap((x) => (x.type === 'say' ? [typeof x.text === 'string' ? x.text : x.text({} as State)] : []))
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
type InsightCard = Extract<Card, { kind: 'insight' }>
const insightCard = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'insight' ? [x.card] : []))[0] as InsightCard | undefined

const gone = (id: string, on: string, more: Partial<KeptInsight> = {}): KeptInsight => ({ status: 'kept', short: `${id} came with less sleep`, text: `${id}: on 4 of 10 days.`, on, ...more })

/** The mock Monday at 21:30, Close waiting; every pattern it shows already decided, so nothing is proposed. */
const atClose = (insights: State['insights'], journalDays: number | null = 10, easy = false): State => {
  let s = apply(initialState(at('21:30')), closeSteps(initialState(at('21:30'))))
  if (easy) s = reduce(s, { type: 'card', cardId: 'wins', action: { type: 'easy' } })
  const decided = Object.fromEntries(s.patterns.map((p) => [p.id, 'rejected' as const]))
  return { ...s, ...(journalDays === null ? {} : { journalDays }), insights: { ...decided, ...insights } }
}
const close = (s: State) => tap(s, 'wins', { type: 'close' })

describe('isKept', () => {
  it('both forms are kept; anything else is not', () => {
    expect(isKept('kept')).toBe(true)
    expect(isKept(gone('a', '2026-11-01'))).toBe(true)
    expect(isKept('rejected')).toBe(false)
    expect(isKept({ status: 'kept', short: 'x' } as never)).toBe(false)
    expect(isKept(null as never)).toBe(false)
    expect(isKept(undefined as never)).toBe(false)
  })

  it('MIN_DAYS is 7', () => {
    expect(MIN_DAYS).toBe(7)
  })
})

describe('Keep on a proposal stores what it said and the day', () => {
  it('stores status, short, text and on', () => {
    const s0 = apply(initialState(at('21:30')), closeSteps(initialState(at('21:30'))))
    const { s: closed, steps } = close(s0)
    const card = insightCard(steps)!
    const kept = tap(apply(closed, steps), card.id, { type: 'accept' })
    expect(kept.s.insights[card.patternId]).toEqual({ status: 'kept', short: card.short, text: card.text, on: s0.date })
    expect(said(kept.steps)).toEqual(["Kept. I'll bring it up on days it applies. See you tomorrow."])
  })
})

describe('the one-time offer at Close', () => {
  it('a kept insight that no longer shows is offered at a full Close, its stale date set at once', () => {
    const s = atClose({ 'old-one': gone('old-one', '2026-11-02') })
    const { s: closed, steps } = close(s)
    expect(said(steps)).toEqual(['Day closed.'])
    expect(steps.some((x) => x.type === 'do' && x.action.type === 'insightStale')).toBe(true)
    const card = insightCard(steps)!
    expect(card).toMatchObject({
      kind: 'insight',
      id: 'insight-stale-old-one',
      patternId: 'old-one',
      text: 'This no longer shows in your last 10 days: old-one came with less sleep.',
      short: 'old-one came with less sleep',
      status: 'open',
      stale: true,
    })
    const after = apply(closed, steps)
    expect(after.insights['old-one']).toMatchObject({ stale: s.date })
  })

  it('its why line names the days in memory', () => {
    const s = atClose({ 'old-one': gone('old-one', '2026-11-02') })
    const card = insightCard(close(s).steps)!
    expect(envelopeOf(card, s).why).toBe('From 10 days in memory.')
  })

  it('none at an easy Close, at a Close that proposes, or when today has an insight card', () => {
    const easy = atClose({ 'old-one': gone('old-one', '2026-11-02') }, 10, true)
    expect(insightCard(tap(easy, 'wins', { type: 'pick', value: 'mood:2' }).steps)).toBeUndefined()

    const proposing = { ...atClose({ 'old-one': gone('old-one', '2026-11-02') }) }
    proposing.insights = { 'old-one': proposing.insights['old-one'] }
    expect(insightCard(close(proposing).steps)?.patternId).not.toBe('old-one')

    const s = atClose({ 'old-one': gone('old-one', '2026-11-02') })
    const card: InsightCard = { kind: 'insight', id: 'insight', patternId: 'x', text: 'x', short: 'x', status: 'kept' }
    const had = reduce(s, { type: 'post', message: { id: 'insight', at: s.now, from: 'hasu', card } })
    expect(closeInsightSteps(had)).toEqual([])
  })

  it('none with under 7 days in memory, or no day count, or for an old "kept" string', () => {
    expect(insightCard(close(atClose({ 'old-one': gone('old-one', '2026-11-02') }, 6)).steps)).toBeUndefined()
    expect(insightCard(close(atClose({ 'old-one': gone('old-one', '2026-11-02') }, null)).steps)).toBeUndefined()
    expect(insightCard(close(atClose({ 'old-one': 'kept' })).steps)).toBeUndefined()
  })

  it('once only: an offer you ignore is not made at the next Close', () => {
    const s = atClose({ 'old-one': gone('old-one', '2026-11-02') })
    const { s: closed, steps } = close(s)
    const after = apply(closed, steps)
    expect(insightCard(close(atClose(after.insights)).steps)).toBeUndefined()
  })

  it('two stale insights: one offer per Close, the oldest kept first', () => {
    const s = atClose({ 'b-two': gone('b-two', '2026-11-05'), 'a-one': gone('a-one', '2026-11-09') })
    const first = close(s)
    expect(insightCard(first.steps)?.patternId).toBe('b-two')
    const after = apply(first.s, first.steps)
    expect(insightCard(close(atClose(after.insights)).steps)?.patternId).toBe('a-one')
  })
})

describe('answers and who reads a stale kept insight', () => {
  const offered = () => {
    const s = atClose({ 'old-one': gone('old-one', '2026-11-02') })
    const { s: closed, steps } = close(s)
    return apply(closed, steps)
  }

  it('Keep leaves it kept and stale; the brief, "what have you learned" and recall still read it; Open does not', () => {
    const { s, steps } = tap(offered(), 'insight-stale-old-one', { type: 'accept' })
    expect(said(steps)).toEqual(['Kept. I will not bring it up until it shows in your days again. See you tomorrow.'])
    expect(s.insights['old-one']).toMatchObject({ status: 'kept', stale: s.date })
    expect(keptLines(s)).toContain('old-one came with less sleep')
    expect(keptOf(s).map((p) => p.id)).toContain('old-one')
    const recall = rememberSteps(s, 'old one', 'mem')
    expect(recall.some((x) => x.type === 'card' && x.card.kind === 'memory' && x.card.items.some((i) => i.id === 'old-one'))).toBe(true)
    expect(insightLine({ ...s, today: {} })).toBeUndefined()
  })

  it('Drop stores rejected; no reader has it', () => {
    const { s, steps } = tap(offered(), 'insight-stale-old-one', { type: 'cancel' })
    expect(said(steps)).toEqual(['Dropped. See you tomorrow.'])
    expect(s.insights['old-one']).toBe('rejected')
    expect(keptLines(s)).not.toContain('old-one came with less sleep')
  })

  it('an ignored offer, or too few days, still leaves it in the brief (F141)', () => {
    expect(keptLines(offered())).toContain('old-one came with less sleep')
    expect(keptLines(atClose({ 'old-one': gone('old-one', '2026-11-02') }, 3))).toContain('old-one came with less sleep')
  })

  it('holding kept ones come first, in pattern order; stale ones after, oldest first', () => {
    const s = initialState(at('11:00'))
    const p = s.patterns[0]
    const mixed = { ...s, insights: { late: gone('late', '2026-11-20'), [p.id]: 'kept' as const, early: gone('early', '2026-11-01') } }
    expect(keptOf(mixed).map((k) => k.id)).toEqual([p.id, 'early', 'late'])
  })
})

describe('damaged stored insights (review R3-001)', () => {
  it('are read by nobody, never offered, and kept as they are by freshen', () => {
    const bad = { a: { status: 'kept', short: 'x' }, b: 5, c: ['kept'], d: null, e: { status: 'kept', short: 1, text: 't', on: '2026-11-01' } } as unknown as State['insights']
    const s = atClose(bad)
    expect(keptOf(s).map((k) => k.id)).toEqual([])
    expect(closeInsightSteps(s)).toEqual([])
    expect(freshen(bad, [{ id: 'a' }, { id: 'b' }, { id: 'e' }])).toEqual(bad)
  })
})

describe('freshen', () => {
  it('clears stale when the pattern holds again; leaves it when it does not', () => {
    const patterns = [{ id: 'back', text: 't', short: 's', strength: 0.4, days: 10 }]
    const out = freshen({ back: gone('back', '2026-11-01', { stale: '2026-11-20' }), away: gone('away', '2026-11-01', { stale: '2026-11-20' }), old: 'kept', no: 'rejected' }, patterns)
    expect(out.back).toEqual(gone('back', '2026-11-01'))
    expect(out.away).toMatchObject({ stale: '2026-11-20' })
    expect(out.old).toBe('kept')
    expect(out.no).toBe('rejected')
  })
})

describe('wiring (source-reading)', () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  it('Close, recall, loading and the day restore use the new pieces', () => {
    expect(src('../mock/assistant.ts')).toContain('closeInsightSteps(')
    expect(src('./ideas.ts')).toContain('keptOf(')
    expect(src('../runtime/useHasu.ts').match(/freshen\(loadInsights\(\)/g)).toHaveLength(2)
    expect(src('./live.ts')).toMatch(/journalDays/)
  })
})
