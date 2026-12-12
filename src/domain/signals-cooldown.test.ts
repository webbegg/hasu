import { describe, expect, it } from 'vitest'
import { initialState, reduce } from './machine'
import { nudgeSteps } from './signals'
import { at } from './time'
import type { Card, Signal, State, Step } from './types'

/** The 2 h cooldown AGENTS.md promises (S2, D1): noticed signal cards come at least 120 minutes apart. */

const blank = (now: string): State => ({ ...initialState(at(now)), learned: {}, patterns: [] })
const nudges = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'nudge' ? [x.card] : []))
const post = (s: State, steps: Step[]) => {
  for (const x of steps) if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card, ...(x.urgent ? { urgent: true } : {}) } })
  return s
}
const idOf = (steps: Step[]) => (nudges(steps)[0] as Card).id
const atTime = (s: State, now: string): State => ({ ...s, now: at(now) })

/** One card of `signal` at `now`, then settled with `how`. */
const settled = (s: State, now: string, signal: Signal, how: 'skip' | 'dismiss' | 'done', block?: string) => {
  s = atTime(s, now)
  const steps = nudgeSteps(s, signal, { block })
  expect(nudges(steps)).toHaveLength(1)
  s = post(s, steps)
  const id = idOf(steps)
  if (how === 'dismiss') return reduce(s, { type: 'dismiss', cardId: id })
  if (how === 'skip') return reduce(s, { type: 'card', cardId: id, action: { type: 'skip' } })
  s = reduce(s, { type: 'card', cardId: id, action: { type: 'accept' } })
  return reduce(s, { type: 'card', cardId: id, action: { type: 'pick', value: 'yes' } })
}

describe('the 2 h cooldown between noticed signal cards (S2)', () => {
  it('a noticed card 119 minutes after a noticed card is held; at 120 it posts', () => {
    const s = settled(blank('10:00'), '10:00', 'stuck', 'skip', 'focus1')
    expect(nudgeSteps(atTime(s, '11:59'), 'late')).toEqual([])
    expect(nudges(nudgeSteps(atTime(s, '12:00'), 'late'))).toHaveLength(1)
  })

  it('a done card also starts the window', () => {
    const s = settled(blank('10:00'), '10:00', 'hyperfocus', 'done')
    expect(nudgeSteps(atTime(s, '11:00'), 'drift', { block: 'focus2' })).toEqual([])
  })

  it('a dismissed noticed card still starts the window', () => {
    const s = settled(blank('10:00'), '10:00', 'stuck', 'dismiss', 'focus1')
    expect(nudgeSteps(atTime(s, '10:30'), 'hyperfocus', { key: 'x' })).toEqual([])
    expect(nudges(nudgeSteps(atTime(s, '12:00'), 'hyperfocus', { key: 'x' }))).toHaveLength(1)
  })

  it('coffee and overthink post inside the window and do not start one', () => {
    // `settled` checks each one posts. Three cards a day at most, so one logged signal per day here.
    for (const logged of ['coffee', 'overthink'] as const) {
      let s = settled(blank('10:00'), '10:00', 'stuck', 'skip', 'focus1')
      s = settled(s, '10:10', logged, 'skip')
      // The window still counts from the noticed card at 10:00, not from the logged one.
      expect(nudges(nudgeSteps(atTime(s, '12:00'), 'late'))).toHaveLength(1)
    }
  })

  it('logged cards alone never hold a noticed card', () => {
    const s = settled(blank('10:00'), '10:00', 'overthink', 'skip')
    expect(nudges(nudgeSteps(atTime(s, '10:05'), 'late'))).toHaveLength(1)
  })

  it('break is unaffected: it posts inside the window and does not start one', () => {
    let s = settled(blank('10:00'), '10:00', 'stuck', 'skip', 'focus1')
    s = settled(s, '10:30', 'break', 'skip', 'focus2')
    const fresh = settled(blank('10:00'), '10:00', 'break', 'skip', 'focus1')
    expect(nudges(nudgeSteps(atTime(fresh, '10:05'), 'late'))).toHaveLength(1)
    expect(nudgeSteps(atTime(s, '11:30'), 'late')).toEqual([])
  })

  it('a card held in focus counts from when it was released, not from when it was posted', () => {
    // A stuck card posted in focus at 10:00 waits; focus ends at 11:30 and it comes then.
    let s = reduce(blank('10:00'), { type: 'focusStart', blockId: 'focus1' })
    const steps = nudgeSteps(s, 'stuck', { block: 'focus0' })
    s = post(s, steps)
    expect(s.messages.at(-1)!.held).toBe(true)
    s = reduce(atTime(s, '11:30'), { type: 'focusEnd' })
    s = reduce(s, { type: 'card', cardId: idOf(steps), action: { type: 'skip' } })
    expect(nudgeSteps(atTime(s, '12:30'), 'late')).toEqual([])
    expect(nudges(nudgeSteps(atTime(s, '13:30'), 'late'))).toHaveLength(1)
  })

  it('a card held in the quiet counts from when writing released it (review R3-002)', () => {
    const card = nudges(nudgeSteps(blank('10:00'), 'stuck', { block: 'focus0' }))[0]
    let s = reduce({ ...blank('10:00'), hush: true }, { type: 'post', message: { id: card.id, at: at('10:00'), from: 'hasu', card } })
    expect(s.messages.at(-1)!.held).toBe(true)
    s = reduce(atTime(s, '11:30'), { type: 'send', id: 'u1', text: 'back' })
    expect(s.messages.find((m) => m.card?.id === card.id)!.shown).toBe(at('11:30'))
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'skip' } })
    expect(nudgeSteps(atTime(s, '12:30'), 'late')).toEqual([])
  })

  it('a day saved before `shown` counts from the time the card was posted (review R3-002)', () => {
    const s = settled(blank('10:00'), '10:00', 'stuck', 'skip', 'focus1')
    const old = { ...s, messages: s.messages.map(({ shown: _shown, ...m }) => m) }
    expect(nudgeSteps(atTime(old, '11:59'), 'late')).toEqual([])
    expect(nudges(nudgeSteps(atTime(old, '12:00'), 'late'))).toHaveLength(1)
  })

  it('breaks (2 breaks skipped) is noticed: it waits for the window and starts one (review R3-002)', () => {
    const s = settled(blank('10:00'), '10:00', 'stuck', 'skip', 'focus1')
    expect(nudgeSteps(atTime(s, '11:00'), 'breaks')).toEqual([])
    const b = settled(blank('10:00'), '10:00', 'breaks', 'skip')
    expect(nudgeSteps(atTime(b, '11:00'), 'late')).toEqual([])
  })
})
