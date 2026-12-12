import { describe, expect, it } from 'vitest'
import { conventions, react, reply } from '../mock/assistant'
import { learnedLine } from './insights'
import { isOpen } from './selectors'
import { brief, toSteps } from '../brain/wire'
import { realDay } from './live'
import { reduce } from './machine'
import { at } from './time'
import { notesFor, seedIdeas } from './ideas'
import type { State, Step } from './types'

/** A real Tuesday at 10:00, with the seeded memory of ideas. */
const tuesday = (): State => {
  const d = new Date(2026, 11, 1, 10, 0)
  return { ...realDay(d), now: at('10:00'), ...seedIdeas(d) }
}
const send = (s: State, text: string) => conventions(text, s) ?? reply(text, s)
const says = (steps: Step[]) => steps.flatMap((x) => (x.type === 'say' ? [x] : []))
const kinds = (steps: Step[]) => steps.flatMap((x) => (x.type === 'do' ? [x.action.type] : []))

describe('notesFor: what Hasu already has on a message', () => {
  it('finds the ideas that share words with it, best match first, and names their topics', () => {
    const n = notesFor(tuesday(), 'how should I split the tokens RFC?')
    expect(n?.label).toBe('From your notes: 4 items in Design tokens')
    expect(n?.items[0].text).toBe('Tokens RFC: semantic layer first, then components')
  })

  it('names two topics when the notes come from both', () => {
    const n = notesFor(tuesday(), 'playwright tests for the tokens')
    expect(n?.label).toMatch(/^From your notes: \d+ items in Design tokens and React and frontend$/)
  })

  it('says 1 item, and nothing at all when there is nothing', () => {
    expect(notesFor(tuesday(), 'what about the IKEA shelf?')?.label).toBe('From your notes: 1 item in Home')
    expect(notesFor(tuesday(), 'sourdough hydration')).toBeUndefined()
  })

  it('shows at most 5, and leaves out an idea by id', () => {
    const s = tuesday()
    const all = notesFor(s, 'tokens design figma theme variables rfc')!
    expect(all.items.length).toBeLessThanOrEqual(5)
    const without = notesFor(s, 'Tokens RFC', all.items[0].id)
    expect(without?.items.map((i) => i.id)).not.toContain(all.items[0].id)
  })
})

describe('Mock answers draw on memory', () => {
  it('a question with notes is answered from them, with the quiet line, and is not parked', () => {
    const steps = send(tuesday(), 'How should I start the tokens RFC?')
    expect(kinds(steps)).not.toContain('park')
    const [say] = says(steps)
    expect(say.text).toBe('The closest in your notes: "Tokens RFC: semantic layer first, then components", 9 days ago.')
    expect(say.notes?.label).toBe('From your notes: 4 items in Design tokens')
  })

  it('a question with no notes is parked as before, with no line', () => {
    const steps = send(tuesday(), 'Should I learn sourdough?')
    expect(kinds(steps)).toEqual(['park'])
    expect(says(steps)[0].notes).toBeUndefined()
  })

  it('a thought filed under a topic shows what was already there, not itself', () => {
    const steps = send(tuesday(), 'Nico wants a football birthday party')
    expect(kinds(steps)).toEqual(['park', 'idea'])
    const notes = says(steps)[0].notes
    expect(notes?.label).toMatch(/^From your notes: \d items? in Nico$/)
    expect(notes?.items.some((i) => i.text === 'Nico wants a football birthday party')).toBe(false)
  })

  it('the notes stay on the message, so they can be opened later', () => {
    const steps = send(tuesday(), 'How should I start the tokens RFC?')
    const say = says(steps)[0]
    const s = reduce(tuesday(), { type: 'post', message: { id: 'k1', at: at('10:00'), from: 'hasu', text: say.text as string, notes: say.notes } })
    expect(s.messages.at(-1)?.notes?.items.length).toBeGreaterThan(0)
  })
})

describe('What do you remember about … (T38)', () => {
  const coffee = { id: 'coffee-sleep', text: 'On 5 of 6 days with 3 or more coffees, you slept badly.', short: '3 coffees came with bad sleep', strength: 5, days: 6 }
  const withKept = (): State => ({ ...tuesday(), patterns: [coffee], insights: { 'coffee-sleep': 'kept' } })
  const memoryCard = (steps: Step[]) => steps.flatMap((x) => (x.type === 'card' && x.card.kind === 'memory' ? [x.card] : []))[0]

  it('shows the exact notes and kept patterns, each with Forget, and says what stays', () => {
    const steps = send(tuesday(), 'What do you remember about the tokens RFC?')
    const card = memoryCard(steps)
    expect(card?.items.length).toBeGreaterThan(0)
    expect(card?.items[0]).toMatchObject({ source: 'idea', text: 'Tokens RFC: semantic layer first, then components' })
    const kept = memoryCard(send(withKept(), 'what do you remember about coffee'))
    expect(kept?.items).toContainEqual({ id: 'coffee-sleep', source: 'insight', text: '3 coffees came with bad sleep' })
  })

  it('says so when there is nothing', () => {
    expect(says(send(tuesday(), 'What do you remember about sourdough?'))[0].text).toBe('Nothing about sourdough in your notes or kept patterns.')
  })

  it('Forget on a note removes it from your notes, and from the card', () => {
    let s = tuesday()
    const card = memoryCard(send(s, 'What do you remember about the tokens RFC?'))!
    s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
    const gone = card.items[0].id
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: gone, source: 'idea' } })
    expect(s.ideas.some((i) => i.id === gone)).toBe(false)
    const after = s.messages.at(-1)?.card
    expect(after?.kind === 'memory' && after.items[0]).toEqual({ id: gone, source: 'idea', text: '', forgotten: true })
    expect(react(card.id, { type: 'forget', itemId: gone, source: 'idea' }, s).map((x) => x.type === 'say' && x.text)).toEqual(["Forgotten. It is gone from Hasu's memory."])
  })

  it('Forget on a kept pattern stops it, and it is never proposed again', () => {
    let s = withKept()
    const card = memoryCard(send(s, 'what do you remember about coffee'))!
    s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: 'coffee-sleep', source: 'insight' } })
    expect(s.insights['coffee-sleep']).toBe('rejected')
    expect(learnedLine(s)).toMatch(/^Nothing kept yet/)
  })

  it('Forget also lets go of a parked copy, so nothing brings the text back tomorrow (verify B1)', () => {
    let s = tuesday()
    for (const step of send(s, 'zebra figma tokens migration plan')) if (step.type === 'do') s = reduce(s, step.action)
    expect(s.parked.map((p) => p.text)).toContain('zebra figma tokens migration plan')
    const card = memoryCard(send(s, 'what do you remember about zebra'))!
    s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
    const row = card.items.find((i) => i.text === 'zebra figma tokens migration plan')!
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: row.id, source: 'idea' } })
    expect(s.parked.map((p) => p.text)).not.toContain('zebra figma tokens migration plan')
  })

  it('the parked copy goes even when the thought had line breaks or double spaces (verify round 2)', () => {
    for (const raw of ['zebra figma tokens\nmigration plan', 'zebra  figma   tokens plan']) {
      let s = tuesday()
      for (const step of send(s, raw)) if (step.type === 'do') s = reduce(s, step.action)
      const card = memoryCard(send(s, 'what do you remember about zebra'))!
      s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
      const row = card.items.find((i) => i.text.startsWith('zebra'))!
      s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: row.id, source: 'idea' } })
      expect(s.parked, raw).toEqual([])
    }
  })

  it('forgetting one of two notes with the same text keeps the other one\'s parked copy (verify round 2)', () => {
    let s = tuesday()
    for (let n = 0; n < 2; n++) for (const step of send(s, 'zebra figma tokens migration plan')) if (step.type === 'do') s = reduce(s, step.action)
    const card = memoryCard(send(s, 'what do you remember about zebra'))!
    s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
    const row = card.items.find((i) => i.text.startsWith('zebra'))!
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: row.id, source: 'idea' } })
    expect(s.parked).toHaveLength(1)
    expect(s.ideas.filter((i) => i.text.startsWith('zebra'))).toHaveLength(1)
  })

  it('an idea and a kept pattern with the same id: Forget touches only the row you tapped (verify advisory)', () => {
    let s: State = { ...withKept(), ideas: [...tuesday().ideas, { id: 'coffee-sleep', date: '2026-12-01', text: 'coffee grinder link', kind: 'thought', topic: 'unsorted' }] }
    const card = memoryCard(send(s, 'what do you remember about coffee'))!
    s = reduce(s, { type: 'post', message: { id: 'k', at: s.now, from: 'hasu', card } })
    s = reduce(s, { type: 'card', cardId: card.id, action: { type: 'forget', itemId: 'coffee-sleep', source: 'idea' } })
    expect(s.ideas.some((i) => i.id === 'coffee-sleep')).toBe(false)
    expect(s.insights['coffee-sleep']).toBe('kept')
  })

  it('asks for one thing when nothing is named (verify advisory)', () => {
    for (const q of ['what do you remember about ?', 'what do you remember about?', 'what do you remember about'])
      expect(says(send(tuesday(), q))[0].text, q).toBe('Ask about one thing, like "what do you remember about tokens".')
  })

  it('a memory card is never an open loop', () => {
    const card = memoryCard(send(tuesday(), 'What do you remember about the tokens RFC?'))!
    expect(isOpen(card)).toBe(false)
  })
})

describe('The Claude brain reads memory too', () => {
  it('the brief carries the notes related to the message', () => {
    const b = brief(tuesday(), 'How should I start the tokens RFC?')
    expect(b).toContain('From your notes (Design tokens):')
    expect(b).toContain('Tokens RFC: semantic layer first, then components (9 days ago)')
  })

  it('the brief says nothing about notes when there are none', () => {
    expect(brief(tuesday(), 'sourdough')).not.toContain('From your notes')
  })

  it("the model's answer gets the same quiet line, worked out by Hasu, not by the model", () => {
    let n = 0
    const steps = toSteps({ say: 'Start with the semantic layer.', ops: [] }, tuesday(), (p) => `${p}${n++}`, 'How should I start the tokens RFC?')
    expect(says(steps ?? [])[0].notes?.label).toBe('From your notes: 4 items in Design tokens')
  })
})
