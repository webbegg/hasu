import { describe, expect, it } from 'vitest'
import { conventions, react } from '../mock/assistant'
import { rules } from '../mock/script'
import { recordOf, seedHistory } from './journal'
import { realDay } from './live'
import { initialState, reduce } from './machine'
import { closeSteps } from './rituals'
import { choseSteps, learn, offers, patternLine, seenCauses, whyOf } from './relief'
import { findCard } from './selectors'
import { at } from './time'
import type { Action, Card, CardAction, Feeling, State, Step } from './types'

const said = (steps: Step[], s?: State) =>
  steps.flatMap((x) => (x.type === 'say' || (x.type === 'card' && x.text) ? [typeof x.text === 'function' ? x.text(s!) : x.text!] : []))
const apply = (s: State, steps: Step[]) => {
  for (const x of steps) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card } })
  }
  return s
}
const run = (s: State, text: string) => {
  const steps = conventions(text, s) ?? []
  return { s: apply(s, steps), steps }
}
const go = (s: State, ...as: Action[]) => as.reduce(reduce, s)
const tap = (s: State, id: string, action: CardAction) => {
  const next = reduce(s, { type: 'card', cardId: id, action })
  return { s: next, steps: react(id, action, next) }
}
const keys = (s: State) => rules(s).map((r) => r.key)
const last = (s: State) => s.reliefs.at(-1)!

/** A real Tuesday, 09:30, in the first focus block, with an empty memory. */
const tuesday = (now = '09:30') => ({ ...realDay(new Date(2026, 11, 1, 7, 5), {}, null), now: at(now), learned: {} })
const feel = (s: State, feeling: Feeling) => go(s, { type: 'relief', id: 'r1' }, { type: 'feel', feeling, id: 'r1' })

describe('Too much: name what is happening', () => {
  it('the button opens one question. Nothing is logged until you answer', () => {
    const s = go(tuesday(), { type: 'relief', id: 'r1' })
    expect(s.relief).toMatchObject({ id: 'r1', step: 'name' })
    expect(s.reliefs).toEqual([])
    expect(go(s, { type: 'reliefClose' }).relief).toBeNull()
  })

  it('typing "too much" opens the same question', () => {
    expect(run(tuesday(), 'this is too much').s.relief?.step).toBe('name')
  })

  it.each([
    ['stuck', 'start'],
    ["I can't start", 'start'],
    ['my thoughts are looping', 'loop'],
    ['so angry right now', 'wound'],
    ['too loud here', 'loud'],
    ['shut down', 'empty'],
    ['too many things', 'many'],
  ] as const)('typing "%s" skips the question: %s', (text, feeling) => {
    const s = run(tuesday(), text).s
    expect(last(s).feeling).toBe(feeling)
  })

  it('a named state is logged with where you were in the day', () => {
    const s = feel(tuesday(), 'start')
    expect(last(s)).toMatchObject({ id: 'r1', feeling: 'start', at: at('09:30'), block: 'focus' })
    expect(s.relief?.step).toBe('offer')
  })

  it('thoughts looping also counts as overthinking in the habit log', () => {
    expect(feel(tuesday(), 'loop').habits.map((h) => h.habit)).toEqual(['overthink'])
  })
})

describe('Too much: one countermeasure', () => {
  it('offers at most 3, best first', () => {
    const s = feel(tuesday(), 'start')
    expect(s.reliefs[0].offered).toEqual(offers(s, 'start'))
    expect(offers(s, 'start').length).toBeLessThanOrEqual(3)
    expect(offers(s, 'start')[0]).toBe('start2')
  })

  it('never offers what you cannot do where you are: no walk on the school run or with Nico', () => {
    expect(offers(tuesday('09:30'), 'loop')).toContain('walk')
    expect(offers(tuesday('08:20'), 'loop')).not.toContain('walk')
    expect(offers(tuesday('17:30'), 'loop')).not.toContain('walk')
  })

  it('what helped you before comes first, with the count as the reason', () => {
    const s = { ...tuesday(), learned: learn(seedHistory(new Date(2026, 11, 1))) }
    expect(offers(s, 'loop')[0]).toBe('walk')
    expect(whyOf(s, 'loop', 'walk')).toBe('Helped you 4 of 5 times.')
    expect(whyOf(tuesday(), 'loop', 'walk')).toBe('You have not tried this yet.')
  })

  it('a guided one runs on this screen, then Hasu asks at once', () => {
    let s = go(feel(tuesday(), 'wound'), { type: 'reliefChoose', measure: 'exhale' })
    expect(s.relief?.step).toBe('doing')
    expect(keys(s)).not.toContain('relief:r1')
    s = go(s, { type: 'reliefDone' })
    expect(s.relief).toBeNull()
    expect(keys(s)).toContain('relief:r1')
  })

  it('one you do away from the screen closes it, and Hasu asks when it should be over', () => {
    const s = go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'walk' })
    expect(s.relief).toBeNull()
    expect(keys({ ...s, now: at('09:39') })).not.toContain('relief:r1')
    expect(keys({ ...s, now: at('09:40') })).toContain('relief:r1')
  })

  it('"Nothing, just log it" keeps the moment and never asks', () => {
    const s = go(feel(tuesday(), 'many'), { type: 'reliefLog' })
    expect(s.relief).toBeNull()
    expect(last(s)).toMatchObject({ feeling: 'many', chosen: 'none' })
    expect(keys({ ...s, now: at('12:00') }).some((k) => k.startsWith('relief:'))).toBe(false)
  })

  it('worry slot: Hasu keeps the thought and books 17:30 for it', () => {
    let s = go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'worry' })
    s = go(s, { type: 'worry', id: 'w1', text: 'Did I break the release' })
    expect(s.reminders).toContainEqual({ id: 'w1', text: 'Think about this now: Did I break the release', at: at('17:30'), done: false })
    expect(s.relief).toBeNull()
    expect(keys({ ...s, now: at('09:50') })).toContain('relief:r1')
  })

  it('shrink today: keep the one thing, the other focus blocks become buffer', () => {
    let s: State = { ...tuesday(), today: { one: 'Tokens RFC' } }
    s = go(feel(s, 'many'), { type: 'reliefChoose', measure: 'shrink' })
    const focus = s.blocks.filter((b) => b.kind === 'focus')
    expect(focus.map((b) => b.title)).toEqual(['Tokens RFC'])
    expect(s.blocks.find((b) => b.id === 'focus3')).toMatchObject({ kind: 'shallow', title: 'Buffer' })
    expect(s.blocks.find((b) => b.id === 'pickup')?.title).toBe('Pickup')
  })
})

/** Answer the check card: how it went, then what came before. */
const answer = (s: State, result: string, causes: string[] = []) => {
  const a = tap(s, 'check-r1', { type: 'pick', value: result })
  return tap(a.s, 'check-r1', { type: 'causes', values: causes })
}

describe('Too much: did it help?', () => {
  const asked = () => {
    const s = go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('09:40') })
    const rule = rules(s).find((r) => r.key === 'relief:r1')!
    return { s: apply(s, rule.steps), steps: rule.steps }
  }

  it('asks once, with the countermeasure by name', () => {
    const { s, steps } = asked()
    expect(said(steps, s)).toEqual(['Did the 10-minute walk help?'])
    expect(findCard(s, 'check-r1')).toMatchObject({ kind: 'check', status: 'open' })
    expect(keys(s)).not.toContain('relief:r1')
  })

  it('Better: saved, and back to the one thing', () => {
    const one = { ...asked().s, today: { one: 'Tokens RFC' } }
    const r = answer(one, 'better')
    expect(last(r.s).result).toBe('better')
    expect(said(r.steps, r.s)).toEqual(['Saved. Back to Tokens RFC.'])
  })

  it('Same: one more try, without the one that did not help', () => {
    const r = answer(asked().s, 'same')
    expect(last(r.s).result).toBe('same')
    const s = apply(r.s, r.steps)
    expect(s.relief?.step).toBe('offer')
    expect(last(s).feeling).toBe('loop')
    expect(last(s).offered).not.toContain('walk')
  })

  it('Worse: Hasu does not offer it again today for this', () => {
    const r = answer(asked().s, 'worse')
    expect(said(r.steps, r.s)[0]).toBe("Stopped. I won't offer the 10-minute walk for this again today.")
    expect(offers(r.s, 'loop')).not.toContain('walk')
  })

  it('Skip is fine and saves nothing about how it went', () => {
    const r = tap(asked().s, 'check-r1', { type: 'skip' })
    expect(last(r.s).result).toBe('skipped')
    expect(r.steps).toEqual([])
  })
})

describe('Too much: empty, shut down', () => {
  it('zero questions. Hasu goes quiet until you write', () => {
    let s = feel(tuesday(), 'empty')
    expect(s.relief?.step).toBe('quiet')
    expect(s.hush).toBe(true)
    s = go(s, { type: 'reliefClose' }, { type: 'post', message: { id: 'k1', at: s.now, from: 'hasu', text: 'Hi' } })
    expect(s.messages.at(-1)?.held).toBe(true)
    expect(keys({ ...s, now: at('12:00') }).some((k) => k.startsWith('relief:'))).toBe(false)
    s = go(s, { type: 'send', id: 'y1', text: 'ok' })
    expect(s.hush).toBe(false)
    expect(s.messages.some((m) => m.held)).toBe(false)
  })
})

describe('Too much: what came before', () => {
  const tired = (): State => ({
    ...tuesday('10:00'),
    today: { sleep: 1 },
    habits: [{ id: 'c', habit: 'coffee', at: at('08:00'), amount: 3 }],
  })

  it('Hasu records what it already saw, without asking: bad sleep, 3 coffees', () => {
    expect(seenCauses(tired())).toEqual(['sleep', 'coffee'])
    expect(last(feel(tired(), 'loop')).seen).toEqual(['sleep', 'coffee'])
    expect(seenCauses(tuesday())).toEqual([])
  })

  it('a meeting that just ended, or the school run, counts as seen too', () => {
    expect(seenCauses(tuesday('08:20'))).toContain('rush')
  })

  it('after "did it help?", one more tap: what came before. What Hasu saw is already picked', () => {
    let s = go(feel(tired(), 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('10:10') })
    s = apply(s, rules(s).find((r) => r.key === 'relief:r1')!.steps)
    const r = tap(s, 'check-r1', { type: 'pick', value: 'better' })
    const card = findCard(r.s, 'check-r1') as Extract<Card, { kind: 'check' }>
    expect(card).toMatchObject({ status: 'open', step: 'why', result: 'better' })
    expect(card.options.slice(0, 2)).toEqual(['sleep', 'coffee'])
    expect(card.options.length).toBeLessThanOrEqual(6)
    expect(card.picked).toEqual(['sleep', 'coffee'])
    expect(r.steps).toEqual([])
    const done = tap(r.s, 'check-r1', { type: 'causes', values: ['sleep', 'said'] })
    expect(last(done.s).causes).toEqual(['sleep', 'said'])
    expect(findCard(done.s, 'check-r1')).toMatchObject({ status: 'done' })
  })

  it('"Nothing, just log it" asks only what came before', () => {
    let s = go(feel(tired(), 'many'), { type: 'reliefLog' })
    const steps = choseSteps(s, last(s))
    expect(said(steps, s)).toEqual(['Logged. What came before?'])
    s = apply(s, steps)
    expect(findCard(s, 'check-r1')).toMatchObject({ kind: 'check', step: 'why', status: 'open' })
    const r = tap(s, 'check-r1', { type: 'causes', values: ['deadline'] })
    expect(last(r.s).causes).toEqual(['deadline'])
    expect(said(r.steps, r.s)).toEqual(['Saved.'])
  })

  it('empty, shut down: never asked, but what Hasu saw is kept', () => {
    const s = feel(tired(), 'empty')
    expect(last(s).seen).toEqual(['sleep', 'coffee'])
  })

  it('memory learns the pattern and says it in plain numbers', () => {
    const s = { ...tuesday(), learned: learn(seedHistory(new Date(2026, 11, 1))) }
    expect(patternLine(s, 'loop')).toBe('Thoughts looping came after bad sleep 4 of 6 times.')
    expect(patternLine(s, 'many')).toBe('Too many things came after a deadline 3 of 3 times.')
    expect(patternLine(tuesday(), 'loop')).toBeUndefined()
  })

  it('answering adds the pattern to what Hasu says', () => {
    let s: State = { ...tired(), learned: learn(seedHistory(new Date(2026, 11, 1))) }
    s = go(feel(s, 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('10:10') })
    s = apply(s, rules(s).find((r) => r.key === 'relief:r1')!.steps)
    const r = answer(s, 'better', ['sleep'])
    expect(said(r.steps, r.s)).toEqual(['Saved. Thoughts looping came after bad sleep 5 of 7 times. Back to Focus block 1.'])
  })

  it('words about hurting yourself are not handled specially any more', () => {
    expect(run(tuesday(), 'I want to hurt myself').s.relief).toBeNull()
  })
})

describe('Too much: memory', () => {
  it('the moment goes into the day record, and memory learns from it', () => {
    const r = answer(
      apply(
        go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('09:40') }),
        rules(go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('09:40') })).find((x) => x.key === 'relief:r1')!.steps,
      ),
      'better',
      ['said'],
    )
    const rec = recordOf(r.s, '2026-12-01')
    expect(rec.relief).toEqual([{ feeling: 'loop', measure: 'walk', result: 'better', causes: ['said'] }])
    expect(learn([rec])['loop:walk']).toEqual({ n: 1, better: 1, worse: 0 })
    expect(learn([rec])['why:loop:said']).toEqual({ n: 1, better: 0, worse: 0 })
  })

  it('the mock Monday starts with a learned memory, so rankings show from day 1', () => {
    expect(Object.keys(initialState().learned).length).toBeGreaterThan(0)
  })

  it('Close the day says how many times, and what helped', () => {
    let s = go(feel(tuesday(), 'loop'), { type: 'reliefChoose', measure: 'walk' }, { type: 'tick', now: at('09:40') })
    s = apply(s, rules(s).find((x) => x.key === 'relief:r1')!.steps)
    s = answer(s, 'better', ['sleep']).s
    s = go(s, { type: 'relief', id: 'r2' }, { type: 'feel', feeling: 'many', id: 'r2' }, { type: 'reliefLog' })
    const wins = closeSteps(s).find((x) => x.type === 'card')
    expect(wins?.type === 'card' && (wins.card as Extract<Card, { kind: 'wins' }>).relief).toBe('2 times. Helped: 10-minute walk. Before it: bad sleep.')
  })
})
