import { describe, expect, it } from 'vitest'
import { conventions, react } from '../mock/assistant'
import { rules } from '../mock/script'
import { soundFor } from '../sound/hasu'
import { habitTotals } from './habits'
import { realDay } from './live'
import { initialState, reduce } from './machine'
import { closeSteps, openSteps } from './rituals'
import { findCard } from './selectors'
import { DEFAULT_PLAN } from './settings'
import { at } from './time'
import type { Action, Card, CardAction, State, Step } from './types'

const actions = (steps: Step[]) => steps.flatMap((s) => (s.type === 'do' ? [s.action] : []))
const said = (steps: Step[], s?: State) =>
  steps.flatMap((x) => (x.type === 'say' || (x.type === 'card' && x.text) ? [typeof x.text === 'function' ? x.text(s!) : x.text!] : []))
const card = (steps: Step[]) => steps.find((x) => x.type === 'card')?.card as Card
const post = (s: State, steps: Step[]) => {
  for (const a of actions(steps)) s = reduce(s, a)
  const c = card(steps)
  return c ? reduce(s, { type: 'post', message: { id: c.id, at: s.now, from: 'hasu', card: c } }) : s
}
const tap = (s: State, id: string, action: CardAction) => reduce(s, { type: 'card', cardId: id, action })
const open = (s: State) => findCard(s, 'open') as Extract<Card, { kind: 'open' }>
const close = (s: State) => findCard(s, 'wins') as Extract<Card, { kind: 'wins' }>
const run = (s: State, text: string) => {
  const steps = conventions(text, s) ?? []
  return { s: actions(steps).reduce<State>((x, a: Action) => reduce(x, a), s), steps }
}

/** A real Tuesday after a Monday that was closed. */
const tuesday = () => realDay(new Date(2026, 11, 1, 7, 5), {}, { date: '2026-11-30', weekday: 'Monday', closed: true })

describe('Open the day', () => {
  it('comes once, at wake-up, and not during quiet hours', () => {
    expect(rules({ ...tuesday(), now: at('06:30') }).map((r) => r.key)).not.toContain('open')
    expect(rules(tuesday()).map((r) => r.key)).toContain('open')
    const opened = post(tuesday(), openSteps(tuesday()))
    expect(rules(opened).map((r) => r.key)).not.toContain('open')
  })

  it('still comes when Hasu opens late. It is never skipped by the clock', () => {
    expect(rules({ ...tuesday(), now: at('11:40') }).map((r) => r.key)).toContain('open')
    expect(rules({ ...tuesday(), now: at('21:40') }).map((r) => r.key)).not.toContain('open')
  })

  it('greets with the real weekday and the kind of day', () => {
    const s = tuesday()
    expect(said(openSteps(s), s)[0]).toBe('Morning. Tuesday, school day.')
    const sat = realDay(new Date(2026, 11, 5, 13, 0))
    expect(said(openSteps(sat), sat)[0]).toBe('Saturday, free day.')
  })

  it('three taps: sleep, energy, the one thing', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    expect(open(s).step).toBe('sleep')
    s = tap(s, 'open', { type: 'pick', value: '2' })
    expect(open(s).step).toBe('energy')
    s = tap(s, 'open', { type: 'pick', value: '3' })
    expect(open(s).step).toBe('one')
    s = tap(s, 'open', { type: 'pick', value: 'Tokens RFC' })
    expect(open(s).status).toBe('done')
    expect(s.today).toEqual({ sleep: 2, energy: 3, one: 'Tokens RFC' })
    expect(said(react('open', { type: 'pick', value: 'Tokens RFC' }, s))).toEqual(['Day open. The one thing: Tokens RFC. Nothing else needs you now.'])
  })

  it('says when nothing else needs you, as a result, and stays quiet about it when something waits (T37)', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    for (let i = 0; i < 3; i++) s = tap(s, 'open', { type: 'skip' })
    expect(said(react('open', { type: 'skip' }, s))).toEqual(['Day open. Nothing else needs you now.'])
    const waiting = reduce(s, {
      type: 'post',
      message: { id: 'n', at: s.now, from: 'hasu', card: { kind: 'nudge', id: 'n', signal: 'coffee', action: 'water', why: 'x', status: 'open' } },
    })
    expect(said(react('open', { type: 'skip' }, waiting))).toEqual(['Day open.'])
  })

  it('every question can be skipped, and nothing is forced', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    for (let i = 0; i < 3; i++) s = tap(s, 'open', { type: 'skip' })
    expect(open(s).status).toBe('done')
    expect(s.today).toEqual({})
    expect(said(react('open', { type: 'skip' }, s))).toEqual(['Day open. Nothing else needs you now.'])
  })

  it('low energy makes the day smaller', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    s = tap(s, 'open', { type: 'skip' })
    s = tap(s, 'open', { type: 'pick', value: '1' })
    s = tap(s, 'open', { type: 'skip' })
    expect(said(react('open', { type: 'skip' }, s))).toEqual(['Low energy. Only the one thing counts today. The rest can wait. Nothing else needs you now.'])
  })

  it('skips sleep when you already said how you slept', () => {
    const { s } = run(tuesday(), 'slept badly')
    expect(open(post(s, openSteps(s))).step).toBe('energy')
  })

  it('suggests the one thing from where you stopped and what you parked', () => {
    const s = { ...tuesday(), breadcrumb: 'tokens RFC, section 4', parked: [{ id: 'p', text: 'Ask Ana about the launch', at: 0 }] }
    expect(open(post(s, openSteps(s))).ones).toEqual(['Continue: tokens RFC, section 4', 'Ask Ana about the launch'])
  })

  it('the one thing can be typed', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    s = tap(tap(s, 'open', { type: 'skip' }), 'open', { type: 'skip' })
    const r = run(s, 'Finish the a11y audit')
    expect(r.s.today.one).toBe('Finish the a11y audit')
    expect(open(r.s).status).toBe('done')
    expect(said(r.steps, r.s)).toEqual(['Day open. The one thing: Finish the a11y audit. Nothing else needs you now.'])
  })
})

describe('Open closes yesterday first, if it was left open', () => {
  const after = () => realDay(new Date(2026, 11, 1, 7, 5), {}, { date: '2026-11-30', weekday: 'Monday', closed: false })

  it('asks first, in 30 s, and you can skip it', () => {
    let s = post(after(), openSteps(after()))
    expect(open(s)).toMatchObject({ step: 'yesterday', prev: { weekday: 'Monday' } })
    s = tap(s, 'open', { type: 'skip' })
    expect(open(s).step).toBe('sleep')
    expect(s.prev?.closed).toBe(false)
  })

  it('closing it is one question', () => {
    let s = post(after(), openSteps(after()))
    s = tap(s, 'open', { type: 'pick', value: 'close' })
    expect(open(s).step).toBe('yesterday-mood')
    s = tap(s, 'open', { type: 'pick', value: '2' })
    expect(s.prev).toMatchObject({ closed: true, mood: 2 })
    expect(open(s).step).toBe('sleep')
  })

  it('the mock Monday follows an unclosed Sunday, to show this path', () => {
    const s = initialState()
    expect(open(post(s, openSteps(s))).step).toBe('yesterday')
  })
})

describe('Close the day', () => {
  const day = () => {
    let s = { ...tuesday(), now: at('21:30') }
    s = run(s, '3 coffees').s
    s = run(s, 'walked 30 min').s
    s = reduce(s, { type: 'today', patch: { one: 'Tokens RFC' } })
    return post(s, closeSteps(s))
  }

  it('pre-fills the habits from the day', () => {
    const chips = close(day()).habits
    expect(chips.filter((c) => c.on).map((c) => [c.id, c.detail])).toEqual([
      ['coffee', undefined],
      ['move', '30 min'],
    ])
    expect(chips.map((c) => c.id)).toEqual(['coffee', 'water', 'move', 'read', 'overthink'])
  })

  it('the chips are your habits from Settings (T36), plus any used today', () => {
    let s = reduce(day(), { type: 'plan', plan: { ...DEFAULT_PLAN, habits: [{ id: 'water', label: 'Water', unit: 'count' }, { id: 'yoga', label: 'Yoga', unit: 'min' }, { id: 'tea', label: 'Tea', unit: 'count' }] } })
    s = run(s, 'log tea').s
    s = run(s, 'log tea').s
    const chips = close(s).habits
    // Coffee and the walk were logged today, so they stay; Reading and Overthinking were removed.
    expect(chips.map((c) => c.id)).toEqual(['water', 'yoga', 'tea', 'coffee', 'move'])
    expect(chips.find((c) => c.id === 'yoga')).toMatchObject({ label: 'Yoga', on: false, detail: undefined })
    expect(chips.find((c) => c.id === 'yoga')?.count).toBeUndefined()
    expect(chips.find((c) => c.id === 'tea')).toMatchObject({ label: 'Tea', count: 2, on: true })
  })

  it('counted habits carry a count; minutes stay a toggle', () => {
    const chips = close(day()).habits
    expect(chips.map((c) => [c.id, c.count])).toEqual([
      ['coffee', 3],
      ['water', 0],
      ['move', undefined],
      ['read', undefined],
      ['overthink', 0],
    ])
  })

  it('tapping a counted habit adds one, and the day follows', () => {
    let s = tap(day(), 'wins', { type: 'more', itemId: 'coffee' })
    expect(habitTotals(s).coffee).toBe(4)
    expect(close(s).habits.find((c) => c.id === 'coffee')).toMatchObject({ count: 4, on: true })
    s = tap(s, 'wins', { type: 'more', itemId: 'water' })
    expect(habitTotals(s).water).toBe(1)
    expect(close(s).habits.find((c) => c.id === 'water')).toMatchObject({ count: 1, on: true })
  })

  it('minus removes one, even from "3 coffees" said at once; at 0 the chip turns off', () => {
    let s = tap(day(), 'wins', { type: 'less', itemId: 'coffee' })
    expect(habitTotals(s).coffee).toBe(2)
    s = tap(tap(s, 'wins', { type: 'less', itemId: 'coffee' }), 'wins', { type: 'less', itemId: 'coffee' })
    expect(habitTotals(s).coffee).toBeUndefined()
    expect(close(s).habits.find((c) => c.id === 'coffee')).toMatchObject({ count: 0, on: false })
    expect(tap(s, 'wins', { type: 'less', itemId: 'coffee' })).toBe(s)
  })

  it('the chips follow the day: a coffee said in chat after the card is posted counts', () => {
    let s = run(day(), 'coffee').s
    expect(close(s).habits.find((c) => c.id === 'coffee')?.count).toBe(4)
    s = tap(s, 'wins', { type: 'less', itemId: 'coffee' })
    expect([habitTotals(s).coffee, close(s).habits.find((c) => c.id === 'coffee')?.count]).toEqual([3, 3])
    s = run(s, 'overthinking').s
    expect(close(s).habits.find((c) => c.id === 'overthink')).toMatchObject({ count: 1, on: true })
  })

  it('toggle on a counted chip keeps the count true to the day', () => {
    const s = tap(day(), 'wins', { type: 'toggle', itemId: 'coffee' })
    expect(close(s).habits.find((c) => c.id === 'coffee')).toMatchObject({ count: 0, on: false })
  })

  it('a new habit without minutes counts; with minutes it is timed, and minus leaves it alone', () => {
    let s = run(day(), 'log tea').s
    s = tap(s, 'wins', { type: 'more', itemId: 'tea' })
    expect(close(s).habits.find((c) => c.id === 'tea')).toMatchObject({ count: 2 })
    s = run(s, 'log stretch 1 min').s
    const stretch = close(s).habits.find((c) => c.id === 'stretch')
    expect([stretch?.count, stretch?.detail]).toEqual([undefined, '1 min'])
    expect(tap(s, 'wins', { type: 'less', itemId: 'stretch' })).toBe(s)
  })

  it('a new habit keeps its chip at 0, and keeps the kind of its first log', () => {
    let s = run(day(), 'log tea').s
    s = tap(s, 'wins', { type: 'less', itemId: 'tea' })
    expect(close(s).habits.find((c) => c.id === 'tea')).toMatchObject({ count: 0, on: false, label: 'Tea' })
    s = tap(s, 'wins', { type: 'more', itemId: 'tea' })
    s = run(s, 'log tea 5 min').s
    expect([habitTotals(s).tea, close(s).habits.find((c) => c.id === 'tea')?.count]).toEqual([2, 2])
    s = run(s, 'log yoga 10 min').s
    s = tap(s, 'wins', { type: 'toggle', itemId: 'yoga' })
    const yoga = close(s).habits.find((c) => c.id === 'yoga')
    expect([yoga?.on, yoga?.count]).toEqual([false, undefined])
  })

  it('plus and minus do nothing on a minutes habit', () => {
    const s = day()
    expect(tap(s, 'wins', { type: 'more', itemId: 'move' })).toBe(s)
    expect(tap(s, 'wins', { type: 'less', itemId: 'move' })).toBe(s)
  })

  it('one tap fixes a habit, and the day follows', () => {
    let s = tap(day(), 'wins', { type: 'toggle', itemId: 'coffee' })
    expect(habitTotals(s).coffee).toBeUndefined()
    s = tap(s, 'wins', { type: 'toggle', itemId: 'read' })
    expect(close(s).habits.find((c) => c.id === 'read')?.on).toBe(true)
    expect(habitTotals(s).read).toBe(0)
  })

  it('asks if the one thing happened', () => {
    expect(close(day()).one).toBe('Tokens RFC')
    const s = tap(day(), 'wins', { type: 'pick', value: 'one:done' })
    expect(close(s).oneDone).toBe(true)
    expect(s.today.oneDone).toBe(true)
  })

  it('"close the day" brings it early, once', () => {
    const s = tuesday()
    const r = run(s, 'close the day')
    expect(card(r.steps)?.kind).toBe('wins')
    expect(said(run(post(s, r.steps), 'close the day').steps)).toEqual(['It is waiting in the stream. Read it, then close it.'])
  })
})

describe('too much during a ritual', () => {
  it('Open shrinks to one question: energy', () => {
    let s = post(tuesday(), openSteps(tuesday()))
    const r = run(s, 'too much')
    s = r.s
    expect(said(r.steps)).toEqual(['OK. One question only. Say "too much" again for help with the rest.'])
    expect(open(s)).toMatchObject({ easy: true, step: 'energy' })
    expect(s.overlay).toBe('none')
    s = tap(s, 'open', { type: 'pick', value: '1' })
    expect(open(s).status).toBe('done')
  })

  it('Close shrinks to one question: how was today', () => {
    let s = post(tuesday(), closeSteps(tuesday()))
    s = run(s, 'too much').s
    expect(close(s).easy).toBe(true)
    s = tap(s, 'wins', { type: 'pick', value: 'mood:2' })
    expect(close(s).status).toBe('closed')
    expect(s.today.mood).toBe(2)
  })

  it('without a ritual, or the second time, it opens "What is happening?"', () => {
    expect(run(tuesday(), 'too much').s.relief?.step).toBe('name')
    const easy = run(post(tuesday(), openSteps(tuesday())), 'too much').s
    expect(run(easy, 'too much').s.relief?.step).toBe('name')
  })
})

describe('ritual sounds', () => {
  it('a chip is a tick. Skip, easy and a habit turned off stay silent', () => {
    const s = post(tuesday(), openSteps(tuesday()))
    expect(soundFor(open(s), { type: 'pick', value: '2' })).toBe('tick')
    expect(soundFor(open(s), { type: 'skip' })).toBeNull()
    expect(soundFor(open(s), { type: 'easy' })).toBeNull()
    const day = run({ ...tuesday(), now: at('21:30') }, 'coffee').s
    const c = post(day, closeSteps(day))
    expect(soundFor(close(c), { type: 'toggle', itemId: 'coffee' })).toBeNull()
    expect(soundFor(close(c), { type: 'toggle', itemId: 'read' })).toBe('tick')
  })

  it('adding one ticks; minus stays silent', () => {
    const day = run({ ...tuesday(), now: at('21:30') }, 'coffee').s
    const c = post(day, closeSteps(day))
    expect(soundFor(close(c), { type: 'more', itemId: 'coffee' })).toBe('tick')
    expect(soundFor(close(c), { type: 'less', itemId: 'coffee' })).toBeNull()
  })
})
