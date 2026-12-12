import { describe, expect, it } from 'vitest'
import { conventions, react } from '../mock/assistant'
import { focusSummary, rules } from '../mock/script'
import { patternsOf } from './insights'
import { recordOf, seedHistory, type DayRecord } from './journal'
import { initialState, reduce } from './machine'
import { learn } from './relief'
import { evidenceOf, muteLine, MUTE_DAYS, nudgeSteps, pickAction, signalRules } from './signals'
import { findCard } from './selectors'
import { at } from './time'
import type { Card, State, Step } from './types'

type Nudge = Extract<Card, { kind: 'nudge' }>

const apply = (s: State, steps: Step[]) => {
  for (const x of steps) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card } })
  }
  return s
}
const nudges = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'nudge' ? [x.card] : []))
const tap = (s: State, cardId: string, action: Parameters<typeof react>[1]) => reduce(s, { type: 'card', cardId, action })

describe('Not useful (T37)', () => {
  const coffee = (s: State) => nudges(nudgeSteps(s, 'coffee'))

  it('mutes that kind of card for 14 days, and says until when', () => {
    const start = { ...blank('11:00'), date: '2026-12-01' }
    const id = coffee(start)[0].id
    const s = tap(apply(start, nudgeSteps(start, 'coffee')), id, { type: 'mute' })
    expect(MUTE_DAYS).toBe(14)
    expect(s.muted).toEqual({ coffee: '2026-12-15' })
    expect(findCard(s, id)).toMatchObject({ status: 'muted', until: '2026-12-15' })
    expect(muteLine('2026-12-15')).toBe('I will not show this kind again until 15 Dec.')
  })

  it('no card of that kind comes before the date; it comes again on it; other kinds still come', () => {
    const muted = { ...blank('11:00'), muted: { coffee: '2026-12-15' } }
    expect(coffee({ ...muted, date: '2026-12-14' })).toEqual([])
    expect(nudges(nudgeSteps({ ...muted, date: '2026-12-14' }, 'overthink'))).toHaveLength(1)
    expect(coffee({ ...muted, date: '2026-12-15' })).toHaveLength(1)
  })

  it('on a day without a real date the card settles, and nothing is stored (review R3-003)', () => {
    const start = { ...blank('11:00'), date: 'mock-monday' }
    const id = coffee(start)[0].id
    const s = tap(apply(start, nudgeSteps(start, 'coffee')), id, { type: 'mute' })
    expect(findCard(s, id)).toMatchObject({ status: 'muted' })
    expect(s.muted).toBeUndefined()
  })

  it('only an open card can be muted', () => {
    const start = { ...blank('11:00'), date: '2026-12-01' }
    const id = coffee(start)[0].id
    const asked = tap(apply(start, nudgeSteps(start, 'coffee')), id, { type: 'accept' })
    expect(tap(asked, id, { type: 'mute' })).toBe(asked)
  })
})

/** A fresh day with no memory: Hasu uses its default order. */
const blank = (now: string): State => ({ ...initialState(at(now)), learned: {}, patterns: [] })

const day = (signals: DayRecord['signals'], i: number): DayRecord => ({
  date: `2026-11-${String(i + 1).padStart(2, '0')}`,
  weekday: 'Monday',
  habits: {},
  wins: [],
  breadcrumb: null,
  closed: true,
  signals,
})

describe('a signal shows one card with one action, Do or Skip', () => {
  it('overthinking, logged in chat, gets one action', () => {
    const steps = conventions('overthinking', blank('11:00'))!
    const [card] = nudges(steps)
    expect(card).toMatchObject({ kind: 'nudge', signal: 'overthink', status: 'open' })
    expect(card.action).toBeTruthy()
  })

  it('the 3rd coffee gets one, the 2nd does not', () => {
    let s = blank('10:00')
    s = apply(s, conventions('2 coffees', s)!)
    expect(nudges(conventions('coffee', { ...s, habits: [] })!)).toEqual([])
    const third = conventions('coffee', s)!
    expect(nudges(third)[0]).toMatchObject({ signal: 'coffee', action: 'water' })
  })

  it('a focus block that ends asks for a body break as a card, not a line', () => {
    let s = reduce(blank('09:10'), { type: 'focusStart', blockId: 'focus1' })
    s = { ...s, now: at('10:40') }
    const steps = focusSummary(s)
    expect(nudges(steps)[0]).toMatchObject({ signal: 'break', action: 'stand' })
    expect(steps.some((x) => x.type === 'say' && x.text === 'Stand up for 5 min. Drink water.')).toBe(false)
  })

  it('Do asks if it helped, then saves the answer. Skip saves a skip.', () => {
    let s = apply(blank('11:00'), nudgeSteps(blank('11:00'), 'overthink'))
    const id = nudges(nudgeSteps(blank('11:00'), 'overthink'))[0].id
    const done = tap(tap(s, id, { type: 'accept' }), id, { type: 'pick', value: 'yes' })
    expect(findCard(tap(s, id, { type: 'accept' }), id)).toMatchObject({ status: 'asked' })
    expect(findCard(done, id)).toMatchObject({ status: 'done', helped: true })
    const no = tap(tap(s, id, { type: 'accept' }), id, { type: 'pick', value: 'no' })
    expect(findCard(no, id)).toMatchObject({ status: 'done', helped: false })
    const unrated = tap(tap(s, id, { type: 'accept' }), id, { type: 'skip' })
    expect(findCard(unrated, id)).toMatchObject({ status: 'done' })
    expect((findCard(unrated, id) as Nudge).helped).toBeUndefined()
    s = tap(s, id, { type: 'skip' })
    expect(findCard(s, id)).toMatchObject({ status: 'skipped' })
  })

  it('the outcome goes into the day record', () => {
    let s = apply(blank('11:00'), nudgeSteps(blank('11:00'), 'overthink'))
    const id = (s.messages.at(-1)!.card as Nudge).id
    s = tap(tap(s, id, { type: 'accept' }), id, { type: 'pick', value: 'yes' })
    const action = (findCard(s, id) as Nudge).action
    expect(recordOf(s, '2026-11-30').signals).toEqual([{ signal: 'overthink', action, outcome: 'done', helped: true }])
  })
})

describe('Hasu never piles up signals', () => {
  it('nothing while one is still open, while Hasu is quiet, or on the Too much screen', () => {
    const s = apply(blank('11:00'), nudgeSteps(blank('11:00'), 'overthink'))
    expect(nudgeSteps(s, 'coffee')).toEqual([])
    expect(nudgeSteps({ ...blank('11:00'), hush: true }, 'coffee')).toEqual([])
    expect(nudgeSteps({ ...blank('11:00'), relief: { id: 'r', step: 'name' } }, 'coffee')).toEqual([])
  })

  it('at most 3 a day, breaks after focus not counted', () => {
    let s = blank('11:00')
    for (const sig of ['overthink', 'coffee', 'late'] as const) {
      const steps = nudgeSteps(s, sig)
      s = apply(s, steps)
      s = tap(s, nudges(steps)[0].id, { type: 'skip' })
    }
    expect(nudgeSteps(s, 'stuck', { block: 'focus2' })).toEqual([])
    expect(nudges(nudgeSteps(s, 'break', { block: 'focus2' }))).toHaveLength(1)
  })
})

describe('signals Hasu notices on its own', () => {
  const skipBreak = (s: State, block: string) => {
    const steps = nudgeSteps(s, 'break', { block })
    s = apply(s, steps)
    return tap(s, nudges(steps)[0].id, { type: 'skip' })
  }

  it('2 skipped breaks: one card, once', () => {
    let s = skipBreak(blank('11:00'), 'focus1')
    expect(signalRules(s)).toEqual([])
    s = skipBreak(s, 'focus2')
    const [rule] = signalRules(s)
    expect(nudges(rule.steps)[0]).toMatchObject({ signal: 'breaks' })
    s = apply(s, rule.steps)
    expect(signalRules(s)).toEqual([])
  })

  it('still in focus at 18:00', () => {
    const s = { ...reduce(blank('16:00'), { type: 'focusStart', blockId: 'focus3' }) }
    expect(signalRules({ ...s, now: at('17:59') }).length).toBe(0)
    const [rule] = signalRules({ ...s, now: at('18:00') })
    expect(nudges(rule.steps)[0]).toMatchObject({ signal: 'late' })
  })

  it('still in focus when your work ends, at the time you set (T35)', () => {
    const s = { ...reduce(blank('16:00'), { type: 'focusStart', blockId: 'focus3' }), notices: { on: true, breakAfter: 120, workEnd: at('17:30') } }
    expect(signalRules({ ...s, now: at('17:29') }).length).toBe(0)
    const [rule] = signalRules({ ...s, now: at('17:30') })
    expect(nudges(rule.steps)[0]).toMatchObject({ signal: 'late', why: 'It is after 17:30 and focus is still on.' })
  })

  it('a focus block that ended with no focus in it, while Hasu was open', () => {
    const used = reduce(blank('12:10'), { type: 'send', id: 'u1', text: 'hi' })
    const [rule] = signalRules({ ...used, now: at('13:05') })
    expect(nudges(rule.steps)[0]).toMatchObject({ signal: 'stuck' })
    // Hasu was not open in that block: it cannot know.
    expect(signalRules({ ...blank('13:05') })).toEqual([])
    // Focus ran in it.
    const focused = { ...reduce(used, { type: 'win', text: 'Focus block 2 · 50 min' }), now: at('13:05') }
    expect(signalRules(focused)).toEqual([])
  })

  it('the runtime gets them through rules()', () => {
    const s = { ...reduce(blank('16:00'), { type: 'focusStart', blockId: 'focus3' }), now: at('18:00') }
    expect(rules(s).some((r) => r.key.startsWith('nudge-late'))).toBe(true)
  })
})

describe('learning which action helps (T14)', () => {
  const j = [
    ...[true, true, true, false].map((h, i) => day([{ signal: 'overthink', action: 'breathe', outcome: 'done', helped: h }], i)),
    ...[false, false, true].map((h, i) => day([{ signal: 'overthink', action: 'walk', outcome: 'done', helped: h }], i + 4)),
  ]

  it('learn() counts each action per signal, rated tries only', () => {
    const l = learn([...j, day([{ signal: 'overthink', action: 'walk', outcome: 'skipped' }], 9)])
    expect(l['sig:overthink:breathe']).toEqual({ n: 4, better: 3, worse: 1 })
    expect(l['sig:overthink:walk']).toEqual({ n: 3, better: 1, worse: 2 })
  })

  it('suggests the action that helped more often, with its evidence', () => {
    const s = { ...blank('11:00'), learned: learn(j) }
    expect(pickAction(s, 'overthink')).toBe('breathe')
    expect(evidenceOf(s, 'overthink', 'breathe')).toBe('Helped you 3 of 4 times.')
    expect(nudges(nudgeSteps(s, 'overthink'))[0]).toMatchObject({ action: 'breathe', evidence: 'Helped you 3 of 4 times.' })
  })

  it('without 3 tries, the default order, and no evidence line', () => {
    expect(pickAction(blank('11:00'), 'overthink')).toBe('walk')
    expect(evidenceOf(blank('11:00'), 'overthink', 'walk')).toBeUndefined()
  })

  it('a walk is not offered in a meeting', () => {
    expect(pickAction(blank('11:40'), 'overthink')).not.toBe('walk')
  })

  it('at Close, the insight side: which action helped, as counts', () => {
    const p = patternsOf([...j, ...Array.from({ length: 3 }, (_, i) => day(undefined, i + 10))]).find((x) => x.id === 'help-overthink')
    expect(p?.text).toBe('When overthinking came up, breathing, 60 s helped 3 of 4 times. The 10-minute walk, 1 of 3.')
  })

  it('the mock history has signals to learn from', () => {
    const l = learn(seedHistory(new Date(2026, 10, 30)))
    expect(Object.keys(l).some((k) => k.startsWith('sig:'))).toBe(true)
  })
})
