import { describe, expect, it } from 'vitest'
import { conventions, reply } from '../mock/assistant'
import { realDay } from './live'
import { initialState, reduce } from './machine'
import { closeSteps } from './rituals'
import { findCard } from './selectors'
import { at } from './time'
import { ideasLine, ideasOf, keywords, kindOf, seedIdeas, topicFor } from './ideas'
import type { Card, State, Step } from './types'

const said = (steps: Step[]) => steps.flatMap((x) => (x.type === 'say' || (x.type === 'card' && x.text) ? [x.text as string] : []))
const apply = (s: State, steps: Step[]) => {
  for (const x of steps) {
    if (x.type === 'do') s = reduce(s, x.action)
    if (x.type === 'card') s = reduce(s, { type: 'post', message: { id: x.card.id, at: s.now, from: 'hasu', card: x.card } })
  }
  return s
}
/** Conventions first, then the mock reply, as the runtime does. */
const send = (s: State, text: string) => {
  const steps = conventions(text, s) ?? reply(text, s)
  return { s: apply(s, steps), steps }
}
const ideasCard = (s: State) => s.messages.map((m) => m.card).filter((c): c is Extract<Card, { kind: 'ideas' }> => c?.kind === 'ideas').at(-1)

/** A real Tuesday at 10:00, with the seeded memory of ideas. */
const tuesday = (): State => {
  const d = new Date(2026, 11, 1, 10, 0)
  return { ...realDay(d), now: at('10:00'), ...seedIdeas(d) }
}
const topicName = (s: State, id: string) => s.topics.find((t) => t.id === id)?.name

describe('Ideas: what kind of thing it is', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc', 'video'],
    ['https://youtu.be/abc', 'video'],
    ['https://vimeo.com/123', 'video'],
    ['https://react.dev/blog', 'link'],
    ['a token linter for Figma', 'thought'],
  ] as const)('%s is a %s', (text, kind) => {
    expect(kindOf(text)).toBe(kind)
  })

  it('keywords skip small words and the parts of a link that say nothing', () => {
    expect(keywords('Watch https://www.youtube.com/watch?v=x the design-tokens talk')).toEqual(['design', 'tokens', 'talk'])
  })
})

describe('Ideas: catch it in one message', () => {
  it('a pasted link is filed under a topic, and the related past items come with it', () => {
    const { s, steps } = send(tuesday(), 'https://youtu.be/xyz design tokens at scale')
    const idea = s.ideas.at(-1)!
    expect(idea).toMatchObject({ kind: 'video', url: 'https://youtu.be/xyz', text: 'design tokens at scale', date: '2026-12-01' })
    expect(topicName(s, idea.topic)).toBe('Design tokens')
    expect(said(steps)[0]).toMatch(/^Filed under Design tokens\. \d related\.$/)
    const card = ideasCard(s)!
    expect(card.items.length).toBeGreaterThan(0)
    expect(card.items.length).toBeLessThanOrEqual(3)
    expect(card.items.some((i) => i.id === idea.id)).toBe(false)
  })

  it('"idea:" catches a thought', () => {
    const { s } = send(tuesday(), 'idea: a token linter for Figma')
    expect(s.ideas.at(-1)).toMatchObject({ kind: 'thought', text: 'a token linter for Figma' })
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Design tokens')
  })

  it('a link with no topic goes to Unsorted, and Hasu says how to give it one', () => {
    const { s, steps } = send(tuesday(), 'https://example.com/sourdough-starter')
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Unsorted')
    expect(said(steps)).toEqual(['Filed under Unsorted. Say "file it under …" to give it a topic.'])
  })

  it('"file it under X" moves it, creates the topic, and Hasu learns its words', () => {
    let s = send(tuesday(), 'https://example.com/sourdough-starter').s
    const r = send(s, 'file it under Baking')
    s = r.s
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Baking')
    expect(said(r.steps)).toEqual(['Moved to Baking. New topic. Next time, sourdough and starter go there.'])
    s = send(s, 'https://bread.example/sourdough-hydration').s
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Baking')
  })

  it('moving to a topic that exists does not create a second one', () => {
    let s = send(tuesday(), 'https://example.com/lego-crane').s
    const before = s.topics.length
    s = send(s, 'move it to nico').s
    expect(s.topics.length).toBe(before)
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Nico')
  })

  it('a thought that fits a topic is parked as before, and filed too', () => {
    const { s, steps } = send(tuesday(), 'Nico needs new football boots')
    expect(s.parked.at(-1)?.text).toBe('Nico needs new football boots')
    expect(topicName(s, s.ideas.at(-1)!.topic)).toBe('Nico')
    expect(said(steps)[0]).toMatch(/^Parked, under Nico\. It comes back at /)
  })

  it('a thought that fits no topic is only parked', () => {
    const s0 = tuesday()
    const { s } = send(s0, 'call the plumber')
    expect(s.parked.at(-1)?.text).toBe('call the plumber')
    expect(s.ideas.length).toBe(s0.ideas.length)
  })

  it('commands are never caught as ideas', () => {
    const s0 = tuesday()
    expect(send(s0, 'remind me to check tokens at 15:00').s.ideas.length).toBe(s0.ideas.length)
    expect(send(s0, 'coffee').s.ideas.length).toBe(s0.ideas.length)
  })

  it('the topic is the one whose words and past items match best', () => {
    const s = tuesday()
    expect(topicName(s, topicFor(s, keywords('vite bundle size regression'))!)).toBe('React and frontend')
    expect(topicFor(s, keywords('sourdough'))).toBeUndefined()
  })
})

describe('Ideas: get them back', () => {
  it('"what do I have on tokens" shows the topic as one card, newest first', () => {
    const s0 = tuesday()
    const { s, steps } = send(s0, 'what do I have on tokens')
    const card = ideasCard(s)!
    const all = s0.ideas.filter((i) => topicName(s0, i.topic) === 'Design tokens')
    expect(card.title).toBe('Design tokens')
    expect(card.items.length).toBe(all.length)
    expect(card.items.map((i) => i.date)).toEqual([...card.items.map((i) => i.date)].sort().reverse())
    expect(said(steps)[0]).toBe(`Design tokens: ${all.length} items.`)
  })

  it('a word that is not a topic searches every idea', () => {
    const { s } = send(tuesday(), 'what do I have on playwright')
    const card = ideasCard(s)!
    expect(card.title).toBe('Matches for "playwright"')
    expect(card.items.every((i) => /playwright/i.test(i.text))).toBe(true)
  })

  it('nothing found says so, in one line', () => {
    const { steps } = send(tuesday(), 'what do I have on knitting')
    expect(said(steps)).toEqual(['Nothing on knitting yet.'])
  })

  it('"my topics" lists them with counts, in one line', () => {
    const { steps } = send(tuesday(), 'my topics')
    expect(said(steps)[0]).toMatch(/^\d topics: Design tokens \d, /)
  })

  it('an ideas card has no question, so it never waits in the dock', () => {
    const { s } = send(tuesday(), 'what do I have on tokens')
    expect(findCard(s, ideasCard(s)!.id)).toBeDefined()
    expect(s.messages.filter((m) => m.card?.kind === 'ideas').length).toBe(1)
  })
})

describe('Ideas: saved', () => {
  it('a first run gets made-up ideas; saved empty ideas stay empty (after Erase)', () => {
    const d = new Date(2026, 11, 1)
    expect(ideasOf(null, d)).toEqual(seedIdeas(d))
    expect(ideasOf('{', d)).toEqual(seedIdeas(d))
    expect(ideasOf('{"topics":[],"ideas":[]}', d)).toEqual({ topics: [], ideas: [] })
  })
})

describe('Ideas: memory', () => {
  it('the mock Monday starts with seeded topics and ideas', () => {
    const s = initialState()
    expect(s.topics.length).toBeGreaterThanOrEqual(5)
    expect(s.ideas.length).toBeGreaterThanOrEqual(12)
  })

  it('Close the day says what was caught today', () => {
    let s = send(tuesday(), 'https://youtu.be/xyz design tokens at scale').s
    s = send(s, 'Nico needs new football boots').s
    expect(ideasLine(s)).toBe('2 ideas: Design tokens, Nico.')
    const wins = closeSteps(s).find((x) => x.type === 'card')
    expect(wins?.type === 'card' && (wins.card as Extract<Card, { kind: 'wins' }>).ideas).toBe('2 ideas: Design tokens, Nico.')
  })
})
