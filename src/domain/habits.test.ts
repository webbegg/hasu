import { describe, expect, it } from 'vitest'
import { conventions } from '../mock/assistant'
import { habitTotals, parseHabit } from './habits'
import { initialState, reduce } from './machine'
import type { Action, State, Step } from './types'

const actions = (steps: Step[]) => steps.flatMap((s) => (s.type === 'do' ? [s.action] : []))
const said = (steps: Step[]) => steps.flatMap((s) => (s.type === 'say' && typeof s.text === 'string' ? [s.text] : []))
const run = (s: State, text: string) => {
  const steps = conventions(text, s) ?? []
  return { s: actions(steps).reduce<State>((x, a: Action) => reduce(x, a), s), steps }
}

describe('parseHabit', () => {
  it.each([
    ['coffee', { habit: 'coffee', amount: 1 }],
    ['2 coffees', { habit: 'coffee', amount: 2 }],
    ['another coffee.', { habit: 'coffee', amount: 1 }],
    ['had a coffee', { habit: 'coffee', amount: 1 }],
    ['glass of water', { habit: 'water', amount: 1 }],
    ['walked 30 min', { habit: 'move', amount: 30 }],
    ['went for a walk', { habit: 'move', amount: undefined }],
    ['20 push-ups', { habit: 'move', amount: undefined }],
    ['read 15 minutes', { habit: 'read', amount: 15 }],
    ['overthinking again', { habit: 'overthink', amount: 1 }],
    ['log meditation 10 min', { habit: 'meditation', amount: 10, label: 'Meditation' }],
  ])('%s', (text, want) => {
    expect(parseHabit(text)).toMatchObject(want)
  })

  it('reads sleep as a 1–3 scale', () => {
    expect(parseHabit('slept badly')).toEqual({ sleep: 1 })
    expect(parseHabit('slept ok')).toEqual({ sleep: 2 })
    expect(parseHabit('Slept well')).toEqual({ sleep: 3 })
  })

  it('leaves everything else to the brain', () => {
    expect(parseHabit('remind me to buy coffee at 10:00')).toBeNull()
    expect(parseHabit('coffee with Sam about tokens')).toBeNull()
    expect(parseHabit('what did I read yesterday')).toBeNull()
  })
})

describe('logging habits by chat', () => {
  it('logs at once, without the model, and counts the day', () => {
    let { s, steps } = run(initialState(), 'coffee')
    expect(said(steps)).toEqual(['Coffee logged. 1 today.'])
    ;({ s, steps } = run(s, '2 coffees'))
    expect(said(steps)).toEqual(['Coffee logged. 3 today.'])
    expect(habitTotals(s).coffee).toBe(3)
  })

  it('adds minutes for walks and reading', () => {
    let { s } = run(initialState(), 'walked 30 min')
    const r = run(s, 'walked 15 min')
    s = r.s
    expect(said(r.steps)).toEqual(['Walk or exercise logged, 15 min. 45 min today.'])
    expect(habitTotals(s).move).toBe(45)
  })

  it('a walk without minutes still counts', () => {
    const { steps } = run(initialState(), 'went for a walk')
    expect(said(steps)).toEqual(['Walk or exercise logged.'])
  })

  it('overthinking is noted without judgement', () => {
    // A signal card follows, so the line stays short.
    const { steps } = run(initialState(), 'overthinking')
    expect(said(steps)).toEqual(['Overthinking noted.'])
    // When Hasu is quiet for you, no card: the full line.
    const quiet = run({ ...initialState(), hush: true }, 'overthinking')
    expect(said(quiet.steps)).toEqual(['Overthinking noted. Noticing it is enough for now.'])
  })

  it('sleep goes to today, not to the habit list', () => {
    const { s, steps } = run(initialState(), 'slept badly')
    expect(s.today.sleep).toBe(1)
    expect(s.habits).toEqual([])
    expect(said(steps)).toEqual(['Noted: slept badly.'])
  })

  it('a new habit is added by using it', () => {
    const { s, steps } = run(initialState(), 'log meditation 10 min')
    expect(habitTotals(s).meditation).toBe(10)
    expect(said(steps)).toEqual(['Meditation logged, 10 min. 10 min today.'])
  })

  it('unhabit removes one habit from the day', () => {
    let { s } = run(initialState(), 'coffee')
    s = reduce(s, { type: 'unhabit', habit: 'coffee' })
    expect(habitTotals(s).coffee).toBeUndefined()
  })
})
