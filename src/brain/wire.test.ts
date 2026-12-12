import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import type { Action, Card, State, Step } from '../domain/types'
import { brief, toSteps } from './wire'

const s = initialState(at('09:20'))
let n = 0
const uid = (p: string) => `${p}${n++}`
const actions = (steps: Step[] | null): Action[] => (steps ?? []).flatMap((x) => (x.type === 'do' ? [x.action] : []))
const said = (steps: Step[] | null) => (steps ?? []).flatMap((x) => (x.type === 'say' && typeof x.text === 'string' ? [x.text] : []))

describe('toSteps: what the model may do', () => {
  it('turns a plain answer into one say step, in the house voice', () => {
    const steps = toSteps({ say: 'Pickup is at 16:15!', ops: [] }, s, uid)
    expect(said(steps)).toEqual(['Pickup is at 16:15.'])
  })

  it('a parked thought filed under a topic carries the id of its note, so Forget can let both go (T38)', () => {
    const t: State = { ...s, topics: [{ id: 'tokens', name: 'Design tokens', words: ['tokens', 'figma'] }], ideas: [] }
    const acts = actions(toSteps({ say: 'Parked.', ops: [{ op: 'park', text: 'figma tokens https://example.com/a  b' }] }, t, uid))
    const idea = acts.find((a) => a.type === 'idea')
    expect(idea?.type === 'idea' && acts.find((a) => a.type === 'park')).toMatchObject({ idea: idea?.type === 'idea' ? idea.idea.id : 'none' })
  })

  it('parks a thought and reminds at an exact time', () => {
    const steps = toSteps(
      {
        say: 'Done.',
        ops: [
          { op: 'park', text: 'Look at the flaky test' },
          { op: 'remind', text: 'Call the dentist', at: '10:15' },
        ],
      },
      s,
      uid,
    )
    const [park, remind] = actions(steps)
    expect(park).toMatchObject({ type: 'park', text: 'Look at the flaky test' })
    expect(remind).toMatchObject({ type: 'remind', reminder: { text: 'Call the dentist', at: at('10:15'), done: false, set: s.now } })
  })

  it('a parked thought that fits a topic is filed there too, as with the mock', () => {
    const filed = actions(toSteps({ say: 'Parked.', ops: [{ op: 'park', text: 'Lego crane for Nico' }] }, s, uid))
    expect(filed.map((a) => a.type)).toEqual(['park', 'idea'])
    expect(filed[1]).toMatchObject({ idea: { topic: 'nico', kind: 'thought' } })
    const loose = actions(toSteps({ say: 'Parked.', ops: [{ op: 'park', text: 'Call the plumber' }] }, s, uid))
    expect(loose.map((a) => a.type)).toEqual(['park'])
  })

  it('strips the final full stop, because Hasu adds its own', () => {
    const [remind] = actions(toSteps({ say: 'Set.', ops: [{ op: 'remind', text: 'Buy milk.', at: '11:00' }] }, s, uid))
    expect(remind).toMatchObject({ reminder: { text: 'Buy milk' } })
  })

  it('moves only blocks that exist, to valid times', () => {
    const steps = toSteps(
      {
        say: 'Moved.',
        ops: [
          { op: 'move', block: 'pickup', to: '17:00' },
          { op: 'move', block: 'nope', to: '17:00' },
          { op: 'move', block: 'lunch', to: '25:00' },
        ],
      },
      s,
      uid,
    )
    expect(actions(steps)).toEqual([{ type: 'moveBlock', id: 'pickup', start: at('17:00') }])
  })

  it('starts focus only inside a focus block', () => {
    expect(actions(toSteps({ say: 'Go.', ops: [{ op: 'focus' }] }, s, uid))).toEqual([{ type: 'focusStart', blockId: 'focus1' }])
    const lunch = initialState(at('13:05'))
    expect(actions(toSteps({ say: 'Go.', ops: [{ op: 'focus' }] }, lunch, uid))).toEqual([])
  })

  it('drops unknown ops and rejects output it cannot use', () => {
    expect(actions(toSteps({ say: 'Hi.', ops: [{ op: 'deleteDay' }, 'x', null] }, s, uid))).toEqual([])
    expect(toSteps('just text', s, uid)).toBeNull()
    expect(toSteps({ say: '  ', ops: [] }, s, uid)).toBeNull()
    expect(toSteps(null, s, uid)).toBeNull()
  })

  it('keeps answers short', () => {
    const [text] = said(toSteps({ say: 'a'.repeat(900), ops: [] }, s, uid))
    expect(text.length).toBeLessThanOrEqual(400)
  })
})

describe('brief: what the model sees', () => {
  it('states the time, the current block and the block ids', () => {
    const b = brief(s)
    expect(b).toContain('Time now: 09:20')
    expect(b).toMatch(/Now: .*focus1/)
    expect(b).toContain('pickup')
  })

  type Nudge = Extract<NonNullable<State['messages'][number]['card']>, { kind: 'nudge' }>
  const nudge = (id: string, minute: string, card: Partial<Nudge>): State['messages'][number] => ({
    id,
    at: at(minute),
    from: 'hasu',
    card: { kind: 'nudge', id, signal: 'break', action: 'stand', why: 'Focus is done.', status: 'open', ...card } as Nudge,
  })

  it("lists today's signals with the time, what Hasu noticed, the action and what came of it, built by rules (T40)", () => {
    const day: State = {
      ...s,
      now: at('15:10'),
      messages: [
        nudge('n1', '10:45', { status: 'done', helped: true }),
        nudge('n2', '12:30', { signal: 'hyperfocus', action: 'walk', why: '2 h 10 min at the computer with no break.', status: 'skipped' }),
        nudge('n3', '14:00', { signal: 'drift', action: 'restart', status: 'done', helped: false }),
        nudge('n4', '15:05', { signal: 'coffee', action: 'water', status: 'asked' }),
      ],
    }
    const b = brief(day)
    expect(b).toContain('Signals today (time, what Hasu noticed, the action offered, what came of it):')
    expect(b).toContain('- 10:45, a focus block ended: standing up, done, it helped')
    expect(b).toContain('- 12:30, you worked a long stretch with no break: the 10-minute walk, skipped')
    expect(b).toContain('- 14:00, a focus block went to messages: 2 minutes on the task, done, it did not help')
    expect(b).toContain('- 15:05, the 3rd coffee came: water instead, doing it now')
    // Rule-built from the kind, never the card's own words.
    expect(b).not.toContain('2 h 10 min at the computer')
  })

  it('says an open signal is not answered and a muted kind was not useful, and keeps only the last 6', () => {
    const many = Array.from({ length: 7 }, (_, i) => nudge(`m${i}`, `1${i}:00`, { signal: 'overthink', action: 'breathe', status: 'skipped' }))
    const day: State = { ...s, now: at('18:00'), messages: [...many, nudge('o', '17:30', {}), nudge('x', '17:40', { signal: 'late', action: 'stop', status: 'muted' })] }
    const b = brief(day)
    expect(b).toContain('- 17:30, a focus block ended: standing up, not answered yet')
    expect(b).toContain('- 17:40, you worked past the end of your day: stopping, you said Not useful')
    expect(b.match(/^- \d\d:\d\d, /gm)).toHaveLength(6)
    expect(b).not.toContain('- 10:00, overthinking')
  })

  it('a damaged saved signal gives no line, and an unknown action or outcome reads plainly (review R3-001 to R3-003)', () => {
    const bad = (id: string, card: Record<string, unknown>, when: unknown = at('11:00')) =>
      ({ ...nudge(id, '11:00', card as Partial<Nudge>), at: when }) as State['messages'][number]
    const day: State = {
      ...s,
      now: at('12:00'),
      messages: [
        bad('a', { signal: 'constructor' }),
        bad('b', { signal: 'toString' }),
        bad('c', {}, null),
        bad('d', {}, 'soon'),
        bad('e', { action: 'juggle', status: 'toString' }),
        bad('f', { status: 'later' }),
      ],
    }
    const b = brief(day)
    expect(b).not.toMatch(/NaN|undefined|object Object/)
    expect(b).toContain('- 11:00, a focus block ended: an action, not answered yet')
    expect(b.match(/^- \d\d:\d\d, /gm)).toHaveLength(2)
  })

  it('a card you let go reads "let go", not "not answered yet" (review R3-004)', () => {
    const day: State = { ...s, now: at('12:00'), messages: [{ ...nudge('g', '11:10', {}), dismissed: at('11:12') }] }
    expect(brief(day)).toContain('- 11:10, a focus block ended: standing up, let go')
  })

  it('has no signals section on a day with none', () => {
    expect(brief(s)).not.toContain('Signals today')
  })

  it('tells the model how to use the signals: facts with times, never counted against the user', async () => {
    const { SYSTEM_PROMPT } = await import('./wire')
    expect(SYSTEM_PROMPT).toContain('"Signals today"')
    expect(SYSTEM_PROMPT).toMatch(/never .*missed/i)
  })
})

describe('Reply on a card (T42, S7): the brief says what you reply about', () => {
  const cards: [string, Card, string][] = [
    ['approval', { kind: 'approval', id: 'a', service: 'slack', verb: 'Send', title: 'Reply to Sam', to: 'Sam', body: 'Hi', status: 'open' }, 'The user replies about: Do · Slack · 10:40 Reply to Sam.'],
    ['choice', { kind: 'choice', id: 'c', question: 'Which one first?', options: [] }, 'The user replies about: Do · Hasu · 10:40 Which one first?'],
    ['brief', { kind: 'brief', id: 'b', title: 'Product sync · 11:30', at: at('11:30'), points: [], status: 'open' }, 'The user replies about: Know · Hasu · 10:40 Product sync · 11:30.'],
    ['answer', { kind: 'answer', id: 'n', rows: [{ text: 'The RFC is in Notion' }], chips: [], status: 'open' }, 'The user replies about: Know · Hasu · 10:40 The RFC is in Notion.'],
  ]
  for (const [kind, card, line] of cards)
    it(`${kind}: one context line, after a send with regarding`, () => {
      let day = reduce(initialState(at('10:40')), { type: 'post', message: { id: 'm', at: at('10:40'), from: 'hasu', card } })
      expect(brief(day)).not.toContain('The user replies about')
      day = reduce({ ...day, now: at('10:45') }, { type: 'send', id: 'u', text: 'Where is it?', regarding: card.id })
      expect(brief(day, 'Where is it?')).toContain(line)
    })
})
