import { describe, expect, it } from 'vitest'
import { conventions } from '../mock/assistant'
import { CHIP_RULES, chipsFor } from './chips'
import { initialState, reduce } from './machine'
import { at } from './time'
import type { Message, State } from './types'

const after = (text: string, more: Partial<Message> = {}, s: State = initialState(at('10:00'))): State =>
  reduce(s, { type: 'post', message: { id: `m${s.messages.length}`, at: s.now, from: 'hasu', text, ...more } })

describe('reply chips, by rule (T38)', () => {
  it('follow Hasu\'s own lines with what you would likely say next', () => {
    expect(chipsFor(after('Tracking paused. Nothing is recorded until you say "resume tracking".'))).toEqual(['Resume tracking'])
    expect(chipsFor(after('Sounds off. Say "sounds on" to bring them back.'))).toEqual(['Sounds on'])
    expect(chipsFor(after('Parked: "look at the cache". It comes back at 17:30, when you close the day.'))).toEqual(["What's next"])
    expect(chipsFor(after('Parked, under Design tokens. It comes back at 17:30, when you close the day.'))).toEqual(["What's next", 'What do I have on Design tokens'])
    expect(chipsFor(after('Day open. The one thing: Tokens RFC.'))).toEqual(["What's next"])
  })

  it('none for a line no rule knows, such as a model answer, or a card', () => {
    expect(chipsFor(after('The RFC can start with the semantic layer.'))).toEqual([])
    expect(chipsFor(after('', { card: { kind: 'brief', id: 'b', title: 'x', at: 0, points: [], status: 'open' } }))).toEqual([])
  })

  it('only under the last line, and only when Hasu is done and nothing is in front', () => {
    const s = after('Sounds off. Say "sounds on" to bring them back.')
    expect(chipsFor(reduce(s, { type: 'send', id: 'y', text: 'ok' }))).toEqual([])
    expect(chipsFor(reduce(s, { type: 'agent', status: 'working' }))).toEqual([])
    expect(chipsFor(after('Sounds off.', { streaming: true }))).toEqual([])
    expect(chipsFor({ ...s, overlay: 'focus' })).toEqual([])
  })

  it('not under a line from long ago, such as one restored hours later (review R3-004)', () => {
    const s = after('Sounds off. Say "sounds on" to bring them back.')
    expect(chipsFor({ ...s, now: s.now + 30 })).toEqual(['Sounds on'])
    expect(chipsFor({ ...s, now: s.now + 31 })).toEqual([])
  })

  it('every chip is a phrase Hasu answers by rule, never by the model', () => {
    // One line per rule (review R3-004): a new rule without a line here fails the count below.
    const lines = [
      'Tracking paused. Nothing is recorded until you say "resume tracking".',
      'Tracking on. Only the app in front and when you are away. No window titles.',
      'Paused until 14:00. No notices, no tracking, and the day\'s cards wait. Say "resume" to start sooner.',
      'From now on, Figma counts as design.',
      'Sounds off. Say "sounds on" to bring them back.',
      'Parked, under Design tokens. It comes back at 17:30, when you close the day.',
      'Parked, under Nico. It comes back at 17:30, when you close the day.',
      'Parked: "look at the cache". It comes back at 17:30, when you close the day.',
      'Low energy. Only the one thing counts today. The rest can wait.',
      'Noted as done: Tokens RFC.',
      'Saved. Back to Tokens RFC.',
    ]
    expect(new Set(lines.map((l) => CHIP_RULES.findIndex(([re]) => re.test(l)))).size).toBe(CHIP_RULES.length)
    for (const line of lines) {
      const s = after(line)
      const chips = chipsFor(s)
      expect(chips.length).toBeGreaterThan(0)
      expect(chips.length).toBeLessThanOrEqual(3)
      for (const c of chips) expect(conventions(c, s), c).not.toBeNull()
    }
  })
})
