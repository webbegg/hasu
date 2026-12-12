import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { journalOf, letGoRun, recordOf, runsOf, type DayRecord, type SignalRecord } from './journal'
import { afterErase, realDay, restore, serialize } from './live'
import { initialState, reduce } from './machine'
import { learn } from './relief'
import { nudgeSteps, signalLines } from './signals'
import { findCard } from './selectors'
import { at } from './time'
import type { Card, Message, State, Step } from './types'

// S21: a signal card you let go is recorded; after 3 in a row Hasu offers once to pause that kind.
type Nudge = Extract<Card, { kind: 'nudge' }>
const blank = (now = '10:00'): State => ({ ...initialState(at(now)), learned: {}, patterns: [] })
const nudge = (id: string, more: Partial<Nudge> = {}): Nudge => ({ kind: 'nudge', id, signal: 'break', action: 'stand', why: 'A focus block ended.', status: 'open', ...more })
const msg = (card: Nudge, more: Partial<Message> = {}): Message => ({ id: card.id, at: at('10:00'), from: 'hasu', card, ...more })
const withMsgs = (...messages: Message[]): State => ({ ...blank(), messages })
const apply = (s: State, steps: Step[]) => {
  for (const x of steps) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card } })
  }
  return s
}
const cardOf = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'nudge' ? [x.card] : []))[0]
const day = (date: string, signals: SignalRecord[]): DayRecord => ({ date, weekday: 'Monday', habits: {}, wins: [], breadcrumb: null, closed: true, signals })
const letGo = (signal: SignalRecord['signal'] = 'break'): SignalRecord => ({ signal, action: 'stand', outcome: 'let go' })

describe('what the journal records', () => {
  it('a dismissed and a passed open nudge are let go, a muted one muted, a Later or waiting one nothing', () => {
    const s = withMsgs(
      msg(nudge('a'), { dismissed: at('10:05') }),
      msg(nudge('b'), { passed: at('10:30') }),
      msg(nudge('c', { status: 'muted', until: '2026-12-14' })),
      msg(nudge('d'), { later: { until: at('12:00'), times: 1 } as Message['later'] }),
      msg(nudge('e')),
      // An asked card you dismissed records nothing: you did it (F144).
      msg(nudge('f', { status: 'asked' }), { dismissed: at('10:40') }),
    )
    expect(recordOf(s, '2026-11-30').signals?.map((x) => x.outcome)).toEqual(['let go', 'let go', 'muted'])
  })

  it('learn ignores let go and muted', () => {
    const j = [day('2026-11-01', [letGo(), { signal: 'break', action: 'stand', outcome: 'muted' }])]
    expect(learn(j)).toEqual({})
  })
})

describe('the run of let go cards, per signal', () => {
  it('runsOf skips today and resets on done, skipped and muted; days without the signal do not break it', () => {
    const j = [
      day('2026-11-01', [letGo(), letGo()]),
      day('2026-11-02', [{ signal: 'break', action: 'stand', outcome: 'done' }]),
      day('2026-11-03', [letGo(), letGo('coffee')]),
      day('2026-11-04', []),
      day('2026-11-05', [letGo()]),
      day('2026-11-06', [letGo('coffee'), { signal: 'coffee', action: 'water', outcome: 'skipped' }, letGo('drift')]),
      day('2026-11-07', [letGo(), letGo(), letGo()]),
    ]
    expect(runsOf(j, '2026-11-07')).toEqual({ break: 2, coffee: 0, drift: 1 })
    expect(runsOf([day('2026-11-01', [letGo(), { signal: 'break', action: 'stand', outcome: 'muted' }])], '2026-11-02')).toEqual({ break: 0 })
  })

  it('a damaged journal is read past, never thrown on (review R4-001, R3-001)', () => {
    const damaged = [
      null,
      'x',
      { date: '2026-11-01', signals: 'nope' },
      { date: '2026-11-02', signals: [null, 5, { action: 'stand', outcome: 'let go' }, { signal: 'break', action: 'stand', outcome: 'odd' }] },
      day('2026-11-03', [letGo()]),
    ] as unknown as DayRecord[]
    expect(runsOf(damaged, '2026-11-04')).toEqual({ break: 1 })
    // Memory as loaded drops a day that is not a record, so the restore reads past it too.
    const d = new Date(2026, 10, 4, 8, 0)
    const loaded = journalOf(JSON.stringify(damaged), d)
    expect(loaded.map((x) => x.date)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03'])
    // A damaged day (R4-001); a damaged record inside one is `learn`'s, from before this slice.
    const days = journalOf(JSON.stringify([null, 'x', 7, day('2026-11-03', [letGo()])]), d)
    expect(restore(null, d, days).runs).toEqual({ break: 1 })
  })

  it('an old saved day, from before S21, restores with no asked and the past runs', () => {
    const old = { ...realDay(new Date(2026, 10, 30, 21, 0)) } as State
    delete old.asked
    delete old.runs
    const s = restore(serialize(old, new Date(2026, 10, 30, 21, 0)), new Date(2026, 11, 1, 8, 0), [day('2026-11-30', [letGo()])])
    expect(s.asked).toBeUndefined()
    expect(s.runs).toEqual({ break: 1 })
  })

  it('letGoRun continues the past run through today', () => {
    const s = { ...withMsgs(msg(nudge('a'), { dismissed: at('10:05') })), runs: { break: 1 } }
    expect(letGoRun(s, 'break')).toBe(2)
    expect(letGoRun(s, 'coffee')).toBe(0)
    const done = { ...s, messages: [...s.messages, msg(nudge('b', { status: 'skipped' }))] }
    expect(letGoRun(done, 'break')).toBe(0)
  })
})

describe('the one-time pause offer', () => {
  it('after 3 let go in a row, the card asks once and sets asked at once', () => {
    const s = { ...blank(), runs: { break: 3 } }
    const steps = nudgeSteps(s, 'break', { block: 'b1' })
    expect(cardOf(steps)).toMatchObject({ pause: 'ask' })
    expect(apply(s, steps).asked).toEqual({ break: true })
    expect(cardOf(nudgeSteps({ ...blank(), runs: { break: 2 } }, 'break', { block: 'b1' }))?.pause).toBeUndefined()
  })

  it('never again for that signal, also when the asking card was let go; another signal still can', () => {
    let s: State = { ...blank(), runs: { break: 3, coffee: 3 } }
    s = apply(s, nudgeSteps(s, 'break', { block: 'b1' }))
    s = reduce(s, { type: 'dismiss', cardId: 'nudge-break-b1' })
    const next = cardOf(nudgeSteps(s, 'break', { block: 'b2' }))
    expect(next).toBeDefined()
    expect(next?.pause).toBeUndefined()
    expect(cardOf(nudgeSteps(s, 'coffee'))?.pause).toBe('ask')
  })

  it('Yes mutes; No takes the question away and the card stays open', () => {
    let s: State = { ...blank(), runs: { break: 3 } }
    s = apply(s, nudgeSteps(s, 'break', { block: 'b1' }))
    const yes = reduce(s, { type: 'card', cardId: 'nudge-break-b1', action: { type: 'mute' } })
    expect(findCard(yes, 'nudge-break-b1')).toMatchObject({ status: 'muted' })
    expect(yes.muted?.break).toBeDefined()
    expect(recordOf(yes, yes.date).signals?.[0].outcome).toBe('muted')
    const no = reduce(s, { type: 'card', cardId: 'nudge-break-b1', action: { type: 'pick', value: 'no' } })
    expect(findCard(no, 'nudge-break-b1')).toMatchObject({ status: 'open', pause: 'no' })
  })
})

describe('the brief', () => {
  it('a passed open card reads "let go"', () => {
    const s = withMsgs(msg(nudge('a'), { passed: at('10:30') }))
    expect(signalLines(s)[0]).toMatch(/, let go$/)
  })
})

describe('memory across days', () => {
  const monday = new Date(2026, 10, 30, 21, 0)
  const tuesday = new Date(2026, 11, 1, 8, 0)

  it('asked is carried to the next day, and Erase forgets it', () => {
    const s = { ...realDay(monday), asked: { break: true as const } }
    expect(restore(serialize(s, monday), tuesday).asked).toEqual({ break: true })
    expect(restore(afterErase(serialize(s, monday), tuesday), tuesday).asked).toBeUndefined()
  })

  it('the day restore sets the past runs', () => {
    const j = [day('2026-11-29', [letGo(), letGo()]), day('2026-11-30', [letGo()])]
    expect(restore(null, tuesday, j).runs).toEqual({ break: 3 })
    expect(restore(null, monday, j).runs).toEqual({ break: 2 })
  })

  it('wiring (source-reading): live.ts and useHasu.ts call runsOf(', () => {
    expect(readFileSync(new URL('./live.ts', import.meta.url), 'utf8')).toContain('runsOf(')
    expect(readFileSync(new URL('../runtime/useHasu.ts', import.meta.url), 'utf8')).toContain('runsOf(')
  })
})
