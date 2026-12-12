import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import type { Action, State, Step } from '../domain/types'
import { conventions, reply, smallestStep } from './assistant'
import { catchUp, due, rules, scenes } from './script'

const actions = (steps: Step[]): Action[] => steps.flatMap((s) => (s.type === 'do' ? [s.action] : []))
const said = (steps: Step[], st: State = initialState()) =>
  steps.flatMap((s) => (s.type === 'say' ? [typeof s.text === 'function' ? s.text(st) : s.text] : s.type === 'card' && s.text ? [s.text] : []))

describe('script', () => {
  it('fires events whose time is crossed by the clock, once', () => {
    const s = initialState(at('07:10'))
    expect(due(s, at('07:10'), at('07:15')).map((e) => e.id)).toEqual(['morning'])
    const fired = reduce(s, { type: 'fired', ids: ['morning'] })
    expect(due(fired, at('07:10'), at('07:15'))).toEqual([])
  })

  it('a jump skips old scenes silently and replays only the current block', () => {
    const s = initialState(at('07:10'))
    const { skip, play } = catchUp(s, at('16:10'))
    expect(play.map((e) => e.id)).toEqual(['focus3', 'pickup-t20', 'pickup-t10'])
    expect(skip).toContain('morning')
    expect(skip).not.toContain('pickup-t20')
  })

  it('ends focus when its block ends, and releases what waited', () => {
    let s: State = reduce(initialState(), { type: 'tick', now: at('09:20') })
    s = reduce(s, { type: 'focusStart', blockId: 'focus1' })
    s = reduce(s, { type: 'post', message: { id: 'x', at: s.now, from: 'hasu', text: 'Sam asked' } })
    s = reduce(s, { type: 'tick', now: at('10:40') })
    const steps = rules(s).flatMap((r) => r.steps)
    expect(actions(steps)).toContainEqual({ type: 'focusEnd' })
    expect(said(steps).join(' ')).toMatch(/1 message waited/)
  })

  it('a reminder fires once at its time', () => {
    let s = reduce(initialState(), { type: 'remind', reminder: { id: 'r', text: 'Call the dentist', at: at('10:00'), done: false } })
    s = reduce(s, { type: 'tick', now: at('10:00') })
    const steps = rules(s).flatMap((r) => r.steps)
    expect(said(steps)).toContain('Reminder: Call the dentist.')
    expect(actions(steps)).toContainEqual({ type: 'reminded', id: 'r' })
  })

  describe('one line 1 h before a time you set (T38)', () => {
    const remind = (set: number, at_: number, done = false) =>
      reduce(initialState(set), { type: 'remind', reminder: { id: 'r', text: 'Call the dentist', at: at_, done, set } })
    const ahead = (s: State) => rules(s).filter((r) => r.key === 'ahead:r')

    it('a reminder set 2 h or more ahead gets one quiet line 1 h before, while it is still open', () => {
      const s = remind(at('09:00'), at('15:00'))
      expect(ahead(reduce(s, { type: 'tick', now: at('13:59') }))).toEqual([])
      const [line] = ahead(reduce(s, { type: 'tick', now: at('14:00') }))
      expect(said(line.steps)).toEqual(['In 1 h, at 15:00: Call the dentist.'])
      expect(line.steps.some((x) => x.type === 'say' && x.urgent)).toBe(false)
    })

    it('once, even after Hasu restarts: the line marks the reminder (review R3-001)', () => {
      let s = reduce(remind(at('09:00'), at('15:00')), { type: 'tick', now: at('14:00') })
      for (const x of ahead(s)[0].steps) if (x.type === 'do') s = reduce(s, x.action)
      expect(ahead(reduce(s, { type: 'tick', now: at('14:20') }))).toEqual([])
    })

    it('no line for a reminder set less than 2 h ahead, one already done, or with less than 15 min left', () => {
      expect(ahead(reduce(remind(at('13:30'), at('15:00')), { type: 'tick', now: at('14:00') }))).toEqual([])
      expect(ahead(reduce(remind(at('09:00'), at('15:00'), true), { type: 'tick', now: at('14:00') }))).toEqual([])
      expect(ahead(reduce(remind(at('09:00'), at('15:00')), { type: 'tick', now: at('14:50') }))).toEqual([])
      const old = reduce(initialState(at('09:00')), { type: 'remind', reminder: { id: 'r', text: 'Call', at: at('15:00'), done: false } })
      expect(ahead(reduce(old, { type: 'tick', now: at('14:00') }))).toEqual([])
    })
  })
})

describe('assistant', () => {
  it('"stopped:" saves where you stopped, without the model', () => {
    const steps = reply('stopped: cart.spec.ts, the retry in addToCart()', initialState())
    expect(actions(steps)).toEqual([{ type: 'breadcrumb', text: 'cart.spec.ts, the retry in addToCart()' }])
    const s = reduce(initialState(), actions(steps)[0])
    expect(s.breadcrumb).toBe('cart.spec.ts, the retry in addToCart()')
  })

  const s = reduce(initialState(), { type: 'tick', now: at('09:30') })

  it('"too much" opens "What is happening?"', () => {
    expect(actions(reply('this is too much', s)).map((a) => a.type)).toEqual(['relief'])
  })

  it('sets a reminder at an exact time', () => {
    const steps = reply('remind me to call the dentist at 15:30', s)
    expect(actions(steps)[0]).toMatchObject({ type: 'remind', reminder: { text: 'Call the dentist', at: at('15:30'), set: at('09:30') } })
    expect(said(steps).join(' ')).toContain('15:30')
  })

  it('moves pickup by asking', () => {
    const steps = reply('move pickup to 17:00', s)
    expect(actions(steps)).toContainEqual({ type: 'moveBlock', id: 'pickup', start: at('17:00') })
  })

  it('parks anything else and says when it comes back', () => {
    const steps = reply('buy batteries for the remote car', s)
    expect(actions(steps)[0]).toMatchObject({ type: 'park', text: 'buy batteries for the remote car' })
    expect(said(steps).join(' ')).toMatch(/Parked/)
  })

  it('the smallest step comes from the open card first', () => {
    const withCard = reduce(s, {
      type: 'post',
      message: {
        id: 'm',
        at: s.now,
        from: 'hasu',
        card: {
          kind: 'checklist',
          id: 'm',
          title: 'Morning',
          due: at('08:15'),
          status: 'open',
          items: [
            { id: 'a', label: 'Breakfast', done: true },
            { id: 'b', label: 'Shoes and jacket', done: false },
          ],
        },
      },
    })
    expect(smallestStep(withCard)).toBe('Shoes and jacket.')
  })
})

describe("what's next, by rule (T38, review R3-003)", () => {
  it('says now, next and where you were, from the plan', () => {
    const s = { ...initialState(at('09:30')), breadcrumb: 'cart.spec.ts' }
    expect(said(conventions("What's next?", s)!, s)[0]).toMatch(/^Now: .+, \d+ (min|h).* left\. Next: .+ at \d\d:\d\d\. You were here: cart\.spec\.ts$/)
  })

  it('only the phrase itself: a longer message is not taken from you', () => {
    expect(conventions("what's next on the RFC after the review?", initialState(at('09:30')))).toBeNull()
  })
})

describe('time-bound cards come early enough (T38)', () => {
  const scene = (id: string) => scenes.find((e) => e.id === id)!
  const pickupAt = (now: number) => {
    const s = initialState(now)
    return { s, leave: s.blocks.find((b) => b.id === 'pickup')!.start }
  }

  it('the pickup card says the minutes really left, and a fact with two options', () => {
    const { leave } = pickupAt(at('07:10'))
    const s = initialState(leave - 17)
    const steps = scene('pickup-t20').steps(s)
    expect(said(steps, s)[0]).toMatch(/in 17 min\. Should I save where you are\?$/)
    expect(steps.some((x) => x.type === 'card')).toBe(true)
  })

  it('with less than 15 min left, the card is not shown; the line closer to the time still comes', () => {
    const { leave } = pickupAt(at('07:10'))
    const late = initialState(leave - 5)
    expect(scene('pickup-t20').steps(late)).toEqual([])
    expect(scene('pickup-t20').steps({ ...late, real: true })).toEqual([])
    expect(said(scene('pickup-t10').steps(late), late)).toEqual(['5 min. Commit or stash now.'])
  })
})
