import { describe, expect, it } from 'vitest'
import { toSteps } from '../brain/wire'
import { due, focusSummary } from '../mock/script'
import { asReplies, envelopeOf, headerOf, homeKey, homeOf, INTENT, intentOf, laterRefusedLine, lineSlotOf, messagesOf, opensHistory, passedLine, replyAbout, replyContext, replyPayload, replyTitle, UNDO_MS } from './inbox'
import { nudgeSteps } from './signals'
import { realDay } from './live'
import { initialState, reduce } from './machine'
import { heldCount, stackOf } from './selectors'
import { at } from './time'
import type { Card, Message, Relief, State, Step } from './types'

const approval = (service: 'slack' | 'github' | 'mail'): Card => ({ kind: 'approval', id: 'a', service, verb: 'Send', title: 'Reply to Sam', to: 'Sam', body: 'Hi', status: 'open' })
const brief: Card = { kind: 'brief', id: 'b', title: 'Product sync · 11:30', at: at('11:30'), points: [], status: 'open' }
const checklist: Card = { kind: 'checklist', id: 'c', title: 'Morning', due: at('08:15'), items: [], status: 'open' }
const card = (c: Card, time = '10:40'): Message => ({ id: 'm', at: at(time), from: 'hasu', card: c })

describe('intentOf: every card kind has one intent, by rule (S2)', () => {
  it('do: the card waits for a decision', () => {
    for (const kind of ['approval', 'choice', 'plan', 'transition', 'nudge', 'insight', 'check'] as const) expect(INTENT[kind]).toBe('do')
  })

  it('know: the card informs and never waits', () => {
    for (const kind of ['brief', 'ideas', 'memory', 'answer'] as const) expect(INTENT[kind]).toBe('know')
  })

  it('routine: the card comes at its own time', () => {
    for (const kind of ['open', 'wins', 'checklist'] as const) expect(INTENT[kind]).toBe('routine')
  })

  it('every kind is in the table, and nothing else', () => {
    expect(Object.keys(INTENT).sort()).toEqual(
      ['answer', 'approval', 'brief', 'check', 'checklist', 'choice', 'ideas', 'insight', 'memory', 'nudge', 'open', 'plan', 'transition', 'wins'].sort(),
    )
  })

  it('reads the intent from a card', () => {
    expect(intentOf(approval('slack'))).toBe('do')
    expect(intentOf(brief)).toBe('know')
    expect(intentOf(checklist)).toBe('routine')
  })
})

describe('headerOf: intent · source · time it came', () => {
  it('a card from a service names the service', () => {
    expect(headerOf(card(approval('slack')))).toBe('Do · Slack · 10:40')
    expect(headerOf(card(approval('github')))).toBe('Do · GitHub · 10:40')
    expect(headerOf(card(approval('mail')))).toBe('Do · Mail · 10:40')
  })

  it('a card from Hasu\'s rules names Hasu', () => {
    expect(headerOf(card(brief, '11:10'))).toBe('Know · Hasu · 11:10')
    expect(headerOf(card(checklist, '08:00'))).toBe('Routine · Hasu · 08:00')
  })

  it('a line with no card has no header', () => {
    expect(headerOf({ id: 'l', at: at('10:50'), from: 'hasu', text: 'Product sync at 11:30.' })).toBeUndefined()
  })

  it('a saved source wins over the kind', () => {
    expect(headerOf({ ...card(brief, '11:10'), source: 'Calendar' })).toBe('Know · Calendar · 11:10')
  })
})

// The mock Monday: Messages and reviews 10:40–11:30, Focus block 2 12:00–13:00, Lunch 13:00–13:45.
const monday = (now: string): State => initialState(at(now))
const post = (s: State, m: Omit<Message, 'at'> & { at?: number }): State => reduce(s, { type: 'post', message: { at: s.now, ...m } as Message })
const last = (s: State) => s.messages.at(-1)!
const tooMuch: Relief = { id: 'r1', at: at('14:02'), feeling: 'too-many', offered: [] } as unknown as Relief
const nudge: Card = { kind: 'nudge', id: 'n', signal: 'coffee', action: 'water', why: 'That is your 3rd coffee today.', status: 'open' }

describe('envelopeOf: source, why now and expiry, by Hasu\'s rules (S3)', () => {
  const s = { ...monday('10:50'), reliefs: [tooMuch], patterns: [{ id: 'walk', text: 't', short: 's', strength: 1, days: 21 }] }
  const env = (c: Card) => envelopeOf(c, s)

  it('the rituals and the day', () => {
    expect(env({ kind: 'open', id: 'o', step: 'sleep', ones: [], status: 'open' } as Card)).toEqual({ source: 'Hasu', why: 'Your day starts.' })
    expect(env({ kind: 'wins', id: 'w', wins: [], parked: [], tomorrow: '', habits: [], status: 'open' })).toEqual({ source: 'Hasu', why: 'The day ends at 21:30.' })
    expect(env(checklist)).toEqual({ source: 'Hasu', why: 'Due at 08:15.' })
    expect(env({ kind: 'transition', id: 't', title: 'Leave for pickup', at: at('16:15'), breadcrumb: '', status: 'open' })).toEqual({ source: 'Hasu', why: 'Leave at 16:15.' })
    expect(env({ kind: 'plan', id: 'p', title: "Today's 3", items: [], status: 'open' })).toEqual({ source: 'Hasu', why: 'Work starts.' })
  })

  it('a drafted message names its service and the verb that sends it', () => {
    expect(envelopeOf(approval('slack'), s, at('10:40'))).toEqual({ source: 'Slack', why: 'Drafted at 10:40. Nothing is sent until you tap Send.' })
  })

  it('a choice has no why: the question is the why', () => {
    expect(env({ kind: 'choice', id: 'c', question: 'Which one?', options: [] })).toEqual({ source: 'Hasu' })
  })

  it('a brief leaves at its time or at the end of the block, whichever is sooner', () => {
    expect(env(brief)).toEqual({ source: 'Hasu', why: 'Starts at 11:30.', expires: at('11:30') })
    expect(env({ ...brief, at: at('12:15') } as Card)).toEqual({ source: 'Hasu', why: 'Starts at 12:15.', expires: at('11:30') })
  })

  it('the Too much brief and check say when Too much was, and never expire', () => {
    expect(env({ kind: 'brief', id: 'shrink-r1', title: 'Today, smaller', at: s.now, points: [], status: 'open' })).toEqual({ source: 'Hasu', why: 'After Too much at 14:02.' })
    expect(env({ kind: 'check', id: 'k', reliefId: 'r1', step: 'result', options: [], picked: [], status: 'open' })).toEqual({ source: 'Hasu', why: 'After Too much at 14:02.' })
  })

  it('a nudge gives its own reason and passes at the end of the block it came in', () => {
    expect(env(nudge)).toEqual({ source: 'Hasu', why: 'That is your 3rd coffee today.', expires: at('11:30') })
  })

  it('an insight counts the days in memory', () => {
    expect(env({ kind: 'insight', id: 'i', patternId: 'walk', text: 't', short: 's', status: 'open' })).toEqual({ source: 'Hasu', why: 'From 21 days in memory.' })
  })

  it('ideas, memory and answers have no why; unprompted, they leave at the end of the block', () => {
    expect(env({ kind: 'answer', id: 'a', rows: [], chips: [], status: 'open' })).toEqual({ source: 'Hasu', expires: at('11:30') })
    expect(env({ kind: 'ideas', id: 'i', title: 'Design tokens', items: [], more: 0 })).toEqual({ source: 'Hasu', expires: at('11:30') })
    expect(env({ kind: 'memory', id: 'm', title: 'Nico', items: [], more: 0 })).toEqual({ source: 'Hasu', expires: at('11:30') })
  })
})

describe('post sets the envelope; nothing else can (S3)', () => {
  it('envelope fields given with a card are replaced by Hasu\'s', () => {
    const s = post(monday('10:50'), { id: 'b', from: 'hasu', card: brief, source: 'Slack', why: 'Urgent', expires: at('23:00') })
    expect(last(s)).toMatchObject({ source: 'Hasu', why: 'Starts at 11:30.', expires: at('11:30') })
  })

  it('an unprompted line leaves at the end of its block; a reply to you does not', () => {
    expect(last(post(monday('10:50'), { id: 'l', from: 'hasu', text: 'Product sync at 11:30.' })).expires).toBe(at('11:30'))
    expect(last(post(monday('10:50'), { id: 'l', from: 'hasu', text: 'Noted.', reply: true })).expires).toBeUndefined()
  })

  it('a know card that answers you never expires; a do card keeps its expiry even in a reply', () => {
    expect(last(post(monday('10:50'), { id: 'a', from: 'hasu', card: { kind: 'answer', id: 'a', rows: [], chips: [], status: 'open' }, reply: true }))).not.toHaveProperty('expires')
    expect(last(post(monday('10:50'), { id: 'n', from: 'hasu', card: nudge, reply: true })).expires).toBe(at('11:30'))
  })

  it('your own messages carry no envelope', () => {
    const m = last(post(monday('10:50'), { id: 'y', from: 'you', text: 'coffee' }))
    expect(m).not.toHaveProperty('source')
    expect(m).not.toHaveProperty('expires')
  })

  it('an answer card from the model is posted with Hasu\'s envelope, whatever its JSON says', () => {
    let s = monday('10:50')
    let n = 0
    const raw = { say: 'Two things.', card: { title: 'Open', rows: [{ text: 'RFC' }, { text: 'Review' }], chips: [], source: 'Slack', why: 'Because', expires: '23:00' }, source: 'Slack', why: 'Because' }
    const steps = asReplies(toSteps(raw, s, (p) => `${p}${n++}`)!)
    for (const step of steps) for (const m of messagesOf(step, s, () => `m${n++}`)) s = reduce(s, { type: 'post', message: m })
    const answer = s.messages.find((m) => m.card)!
    expect(answer.source).toBe('Hasu')
    expect(answer).not.toHaveProperty('why')
    expect(answer).not.toHaveProperty('expires')
    expect(answer.card).not.toHaveProperty('source')
    expect(answer.card).not.toHaveProperty('why')
  })

  it('a message held in focus counts its expiry from the block it is released in', () => {
    let s = reduce(monday('12:05'), { type: 'focusStart', blockId: 'focus2' })
    s = post(s, { id: 'l', from: 'hasu', text: 'Lunch at 13:00.' })
    s = post(s, { id: 'b', from: 'hasu', card: { ...brief, at: at('14:00') } as Card })
    expect(s.messages.find((m) => m.id === 'b')!.expires).toBe(at('13:00'))
    s = reduce(reduce(s, { type: 'tick', now: at('13:00') }), { type: 'focusEnd' })
    expect(s.messages.find((m) => m.id === 'l')!.expires).toBe(at('13:45'))
    expect(s.messages.find((m) => m.id === 'b')!.expires).toBe(at('13:45'))
  })
})

describe('replies (S4): asReplies and messagesOf', () => {
  it('asReplies marks every line and card of one answer, and nothing else', () => {
    const steps: Step[] = [{ type: 'think', activity: 'Reading', ms: 1 }, { type: 'say', text: 'Noted.' }, { type: 'card', card: brief }, { type: 'wait', ms: 1 }]
    expect(asReplies(steps).map((x) => ('reply' in x ? x.reply : undefined))).toEqual([undefined, true, true, undefined])
  })

  it('messagesOf builds the line and the card of one step, each with urgent and reply', () => {
    let n = 0
    const ms = messagesOf({ type: 'card', card: nudge, text: 'Coffee logged.', urgent: true, reply: true }, monday('10:50'), () => `m${n++}`)
    expect(ms).toEqual([
      { id: 'm0', at: at('10:50'), from: 'hasu', text: 'Coffee logged.', urgent: true, reply: true },
      { id: 'm1', at: at('10:50'), from: 'hasu', card: nudge, urgent: true, reply: true },
    ])
  })

  it('messagesOf reads a line written from the state when it plays', () => {
    const [m] = messagesOf({ type: 'say', text: (s) => `It is ${s.now}.`, notes: undefined }, monday('10:50'), () => 'x')
    expect(m).toEqual({ id: 'x', at: at('10:50'), from: 'hasu', text: `It is ${at('10:50')}.` })
  })

  it('the reply to "coffee" leaves its line unexpired and the nudge with its block-end expiry', () => {
    let s = monday('10:50')
    let n = 0
    for (const step of asReplies([{ type: 'say', text: 'Coffee logged.' }, { type: 'card', card: nudge }]))
      for (const m of messagesOf(step, s, () => `m${n++}`)) s = reduce(s, { type: 'post', message: m })
    expect(s.messages.map((m) => m.expires)).toEqual([undefined, at('11:30')])
  })
})

// Plays steps as the runner does: actions dispatched, lines and cards posted (useHasu `play`).
const play = (s: State, steps: Step[]): State => {
  let n = s.messages.length
  for (const step of steps) {
    if (step.type === 'do') s = reduce(s, step.action)
    for (const m of messagesOf(step, s, () => `p${n++}`)) s = reduce(s, { type: 'post', message: m })
  }
  return s
}
const inFocus2 = () => reduce(monday('12:05'), { type: 'focusStart', blockId: 'focus2' })
const endFocus = (s: State) => play(reduce(s, { type: 'tick', now: at('13:00') }), focusSummary(reduce(s, { type: 'tick', now: at('13:00') })))
const byId = (s: State, id: string) => s.messages.find((m) => m.id === id)!

describe('cadence: the breakpoint rule (S4)', () => {
  it('urgent lines come at once in focus: the real-day pickup line is not held, and nothing waited', () => {
    let s = realDay(new Date(2026, 10, 30, 15, 55))
    s = reduce(s, { type: 'focusStart', blockId: 'focus3' })
    const scene = due(s, at('15:54'), at('15:55')).find((e) => e.id === 'pickup-t20')!
    s = play(s, scene.steps(s))
    expect(s.messages.at(-1)).toMatchObject({ urgent: true, about: 'leave' })
    expect(s.messages.at(-1)!.held).toBe(false)
    expect(heldCount(s)).toBe(0)
  })

  it('a reply to you is never held in focus; an unprompted line at the same minute is', () => {
    let s = post(inFocus2(), { id: 'r', from: 'hasu', text: 'Noted.', reply: true })
    s = post(s, { id: 'u', from: 'hasu', text: 'Lunch at 13:00.' })
    expect(byId(s, 'r').held).toBe(false)
    expect(byId(s, 'u').held).toBe(true)
  })

  it('a non-urgent brief in focus waits, and comes at the end of the block, after the rest', () => {
    let s = post(inFocus2(), { id: 'b', from: 'hasu', card: { ...brief, at: at('14:00') } as Card })
    expect(byId(s, 'b').held).toBe(true)
    s = endFocus(s)
    expect(byId(s, 'b').held).toBe(false)
    expect(s.messages.findIndex((m) => m.id === 'b')).toBeGreaterThan(s.messages.findIndex((m) => m.text?.startsWith('Block done')))
  })

  it('a non-urgent nudge in focus is still open after the release, and passes at the end of the release block', () => {
    let s = post(inFocus2(), { id: 'n', from: 'hasu', card: nudge })
    expect(byId(s, 'n').held).toBe(true)
    s = endFocus(s)
    expect(byId(s, 'n')).toMatchObject({ held: false, expires: at('13:45'), card: { status: 'open' } })
  })
})

describe('lineSlotOf: the newest line or know card, one at a time (S4)', () => {
  it('after a focus block, the slot is the "Block done" line, not what it released; a released brief has not expired', () => {
    let s = post(inFocus2(), { id: 'l', from: 'hasu', text: 'Lunch at 13:00.' })
    s = post(s, { id: 'b', from: 'hasu', card: { ...brief, at: at('14:00') } as Card })
    s = endFocus(s)
    expect(lineSlotOf(s)?.text).toMatch(/^Block done: 55 min on Focus block 2\. .* waited, here they are\.$/)
    expect(byId(s, 'b').expires).toBeGreaterThan(s.now)
  })

  it('a newer line replaces it; do and routine cards never take it', () => {
    let s = post(monday('10:50'), { id: 'a', from: 'hasu', text: 'First.' })
    s = post(s, { id: 'c', from: 'hasu', card: approval('slack') })
    s = post(s, { id: 'k', from: 'hasu', card: checklist })
    expect(lineSlotOf(s)?.id).toBe('a')
    s = post(s, { id: 'b', from: 'hasu', card: brief })
    expect(lineSlotOf(s)?.id).toBe('b')
  })

  it('what the quiet of "empty, shut down" held comes back into the slot when you write (review R3-002)', () => {
    let s = { ...monday('10:50'), hush: true }
    s = post(s, { id: 'u', from: 'hasu', text: 'Product sync at 11:30.' })
    expect(byId(s, 'u').held).toBe(true)
    s = reduce(s, { type: 'send', id: 'y', text: 'ok' })
    expect(lineSlotOf(s)?.id).toBe('u')
  })

  it('your own messages and held ones are not in it', () => {
    let s = post(inFocus2(), { id: 'r', from: 'hasu', text: 'Noted.', reply: true })
    s = post(s, { id: 'u', from: 'hasu', text: 'Lunch at 13:00.' })
    s = post(s, { id: 'y', from: 'you', text: 'ok' })
    expect(lineSlotOf(s)?.id).toBe('r')
  })

  it('once replaced, a line never comes back: when the newest expires, the slot is empty', () => {
    let s = post(monday('10:50'), { id: 'old', from: 'hasu', text: 'Product sync at 11:30.' })
    s = post(s, { id: 'b', from: 'hasu', card: { ...brief, at: at('10:55') } as Card })
    expect(lineSlotOf(reduce(s, { type: 'tick', now: at('10:54') }))?.id).toBe('b')
    expect(lineSlotOf(reduce(s, { type: 'tick', now: at('10:55') }))).toBeUndefined()
  })

  it('the reply to "coffee": its line in the slot, the nudge on the stack until the end of the block', () => {
    const s = play(monday('10:50'), asReplies([{ type: 'say', text: 'Coffee logged.' }, { type: 'card', card: nudge }]))
    expect(lineSlotOf(s)?.text).toBe('Coffee logged.')
    expect(stackOf(s).map((c) => c.id)).toEqual(['n'])
    expect(s.messages.find((m) => m.card)!.expires).toBe(at('11:30'))
  })
})

describe('expiry (S5): know items leave, do cards pass', () => {
  const nudgeAt = (now: string) => post(monday(now), { id: 'n', from: 'hasu', card: nudge })

  it('a do card still open at its expiry passes, quietly, at that minute', () => {
    const s = reduce(nudgeAt('10:50'), { type: 'tick', now: at('11:31') })
    expect(byId(s, 'n').passed).toBe(at('11:30'))
    expect(passedLine(byId(s, 'n'))).toBe('Passed at 11:30.')
    expect(stackOf(s)).toEqual([])
  })

  it('not before its minute', () => {
    expect(byId(reduce(nudgeAt('10:50'), { type: 'tick', now: at('11:29') }), 'n').passed).toBeUndefined()
  })

  it('a card set aside for Later still passes at its expiry: its moment went by (review R3-001)', () => {
    const s = reduce(nudgeAt('10:50'), { type: 'later', cardId: 'n' } as never)
    expect(byId(s, 'n').later).toBeDefined()
    expect(byId(reduce(s, { type: 'tick', now: at('11:30') }), 'n').passed).toBe(at('11:30'))
  })

  it('an answered, dismissed or held card does not pass', () => {
    let s = reduce(nudgeAt('10:50'), { type: 'card', cardId: 'n', action: { type: 'skip' } } as never)
    expect(byId(reduce(s, { type: 'tick', now: at('11:30') }), 'n').passed).toBeUndefined()
    s = reduce(nudgeAt('10:50'), { type: 'dismiss', cardId: 'n' } as never)
    expect(byId(reduce(s, { type: 'tick', now: at('11:30') }), 'n').passed).toBeUndefined()
    s = post(inFocus2(), { id: 'h', from: 'hasu', card: { ...nudge, id: 'h' } })
    expect(byId(reduce(s, { type: 'tick', now: at('13:00') }), 'h').passed).toBeUndefined()
  })

  it('know cards never pass: they only leave the line slot', () => {
    const s = reduce(post(monday('10:50'), { id: 'b', from: 'hasu', card: brief }), { type: 'tick', now: at('11:30') })
    expect(byId(s, 'b').passed).toBeUndefined()
    expect(lineSlotOf(s)).toBeUndefined()
  })

  it('a passed nudge frees the one signal slot', () => {
    const s = nudgeAt('10:50')
    expect(nudgeSteps(s, 'overthink')).toEqual([])
    expect(nudgeSteps(reduce(s, { type: 'tick', now: at('11:30') }), 'overthink')).not.toEqual([])
  })
})

describe('homeOf: the home is the top card (S6, I8)', () => {
  const transition = (id: string, time: string): Card => ({ kind: 'transition', id, title: `Leave ${id}`, at: at(time), breadcrumb: '', status: 'open' })
  const choice = (id: string): Card => ({ kind: 'choice', id, question: `Which ${id}?`, options: [] })
  const nudgeCard = (id: string): Card => ({ ...nudge, id })

  it('the top card, then "N more waiting · next at HH:MM" from a card after the top one', () => {
    let s = post(monday('10:50'), { id: 'm1', from: 'hasu', card: choice('c1') })
    s = post(s, { id: 'm2', from: 'hasu', card: transition('t1', '16:15') })
    s = post(s, { id: 'm3', from: 'hasu', card: choice('c2') })
    const h = homeOf(s)
    expect(h.top?.id).toBe('t1')
    expect(h.waiting).toBe('2 more waiting')
    // The timed card is on top: "next at" only reads the cards after it.
    s = post(s, { id: 'm4', from: 'hasu', card: transition('t2', '17:00') })
    expect(homeOf(s).waiting).toBe('3 more waiting · next at 17:00')
  })

  it('no waiting line when the top card is the only one', () => {
    const h = homeOf(post(monday('10:50'), { id: 'm1', from: 'hasu', card: choice('c1') }))
    expect(h.top?.id).toBe('c1')
    expect(h.waiting).toBeUndefined()
  })

  it('nothing waiting: "Nothing needs you." and the next block; after the last block, no next', () => {
    expect(homeOf(monday('10:50'))).toMatchObject({ top: undefined, empty: 'Nothing needs you.', next: 'Next: Product sync at 11:30.' })
    const late = { ...monday('10:50'), blocks: [] }
    expect(homeOf(late).empty).toBe('Nothing needs you.')
    expect(homeOf(late).next).toBeUndefined()
  })

  it('the morning checklist stays in the Now strip, not the top card', () => {
    const s = post(monday('07:30'), { id: 'm1', from: 'hasu', card: { ...checklist, id: 'morning' } })
    expect(homeOf(s).top).toBeUndefined()
  })

  it('handled: answered and auto-saved do and routine cards; know cards never count', () => {
    let s = post(monday('10:50'), { id: 'm1', from: 'hasu', card: nudgeCard('n1') })
    s = reduce(s, { type: 'card', cardId: 'n1', action: { type: 'skip' } } as never)
    s = post(s, { id: 'm2', from: 'hasu', card: { ...transition('t1', '10:00'), status: 'saved' } as Card })
    s = post(s, { id: 'm3', from: 'hasu', card: brief })
    s = post(s, { id: 'm4', from: 'hasu', card: choice('c1') })
    const h = homeOf(s)
    expect(h.handled).toBe(2)
    expect(h.handledLine).toBe('Earlier today: 2 handled')
    expect(homeOf(monday('10:50')).handledLine).toBeUndefined()
  })

  it('a dismissed card counts as handled; one set aside for Later does not', () => {
    let s = post(monday('10:50'), { id: 'm1', from: 'hasu', card: choice('c1') })
    s = post(s, { id: 'm2', from: 'hasu', card: choice('c2') })
    s = reduce(s, { type: 'dismiss', cardId: 'c1' })
    s = reduce(s, { type: 'later', cardId: 'c2', until: at('11:30') })
    expect(homeOf(s).handled).toBe(1)
    expect(homeOf(s).top).toBeUndefined()
  })

  it('the line slot: the newest line, replaced by the next, gone when it expires', () => {
    let s = post(monday('10:50'), { id: 'l1', from: 'hasu', text: 'Product sync at 11:30.' })
    expect(homeOf(s).line?.id).toBe('l1')
    s = post(s, { id: 'l2', from: 'hasu', text: 'One question is ready.' })
    expect(homeOf(s).line?.id).toBe('l2')
    expect(homeOf(reduce(s, { type: 'tick', now: at('11:30') })).line).toBeUndefined()
  })

  it('after "Shrink today" in Too much, the brief is still in the line slot one minute later', () => {
    const shrunk: Card = { kind: 'brief', id: 'shrink-r1', title: 'Today, smaller', at: at('14:02'), points: [], status: 'open' }
    let s = { ...monday('14:02'), reliefs: [tooMuch] }
    s = post(s, { id: 'b', from: 'hasu', card: shrunk, reply: true })
    s = reduce(s, { type: 'tick', now: at('14:03') })
    expect(homeOf(s).line?.id).toBe('b')
  })

  it('dismiss, then Undo, brings the card back on top; Later sets it aside; the second Later is refused', () => {
    let s = post(monday('10:50'), { id: 'm1', from: 'hasu', card: choice('c1') })
    s = reduce(s, { type: 'dismiss', cardId: 'c1' })
    expect(homeOf(s).top).toBeUndefined()
    s = reduce(s, { type: 'undismiss', cardId: 'c1' })
    expect(homeOf(s).top?.id).toBe('c1')
    expect(UNDO_MS).toBe(5000)
    s = reduce(s, { type: 'later', cardId: 'c1', until: at('11:00') })
    expect(homeOf(s).top).toBeUndefined()
    s = reduce(reduce(s, { type: 'tick', now: at('11:00') }), { type: 'later', cardId: 'c1', until: at('11:10') })
    s = reduce(s, { type: 'tick', now: at('11:10') })
    expect(homeOf(s).top?.id).toBe('c1')
    expect(laterRefusedLine(s, 'c1')).toBe('Later twice already. Do it or dismiss it.')
  })
})

describe('Reply on a card (S7, I9)', () => {
  const choiceCard: Card = { kind: 'choice', id: 'c', question: 'Which one first?', options: [{ id: 'a', label: 'A' }] }
  const answer: Card = { kind: 'answer', id: 'n', rows: [{ text: 'The RFC is in Notion' }], chips: [], status: 'open' }

  it('is offered on approval, choice, brief and answer cards, with the card\'s title', () => {
    expect(replyTitle(approval('slack'))).toBe('Reply to Sam')
    expect(replyTitle(choiceCard)).toBe('Which one first?')
    expect(replyTitle(brief)).toBe('Product sync · 11:30')
    expect(replyTitle(answer)).toBe('The RFC is in Notion')
    expect(replyTitle({ ...answer, title: 'The RFC' } as Card)).toBe('The RFC')
    expect(replyTitle(nudge)).toBeUndefined()
    expect(replyTitle(checklist)).toBeUndefined()
  })

  it('the payload is the text and the card id; your message keeps it', () => {
    expect(replyPayload('Where is it?', card(choiceCard))).toEqual({ text: 'Where is it?', regarding: 'c' })
    const s = reduce(monday('10:50'), { type: 'send', id: 'u', text: 'Where is it?', regarding: 'c' })
    expect(last(s)).toMatchObject({ from: 'you', regarding: 'c' })
    expect(last(reduce(monday('10:50'), { type: 'send', id: 'u', text: 'Hi' }))).not.toHaveProperty('regarding')
  })

  it('a reply settles no card: a do card waits until its own buttons', () => {
    let s = post(monday('10:50'), { id: 'm', from: 'hasu', card: choiceCard })
    s = reduce(s, { type: 'send', id: 'u', text: 'A, I think', regarding: 'c' })
    expect(homeOf(s).top?.id).toBe('c')
  })

  it('the context line names the card by its header and title', () => {
    expect(replyContext(card(approval('slack')))).toBe('The user replies about: Do · Slack · 10:40 Reply to Sam.')
    expect(replyContext({ id: 'l', at: at('10:40'), from: 'hasu', text: 'x' })).toBeUndefined()
  })
})

describe('opensHistory: only the "Block done" line opens what focus released (review R3-003)', () => {
  const focusDone = () => {
    let s = reduce(monday('12:00'), { type: 'focusStart', blockId: 'focus2' })
    s = post(s, { id: 'b', from: 'hasu', card: brief })
    s = post({ ...s, now: at('13:00') }, { id: 'done', from: 'hasu', text: 'Block done: 60 min on Focus block 2. 1 message waited, here they are.', urgent: true })
    return reduce(s, { type: 'focusEnd' })
  }

  it('the line right before the released messages opens them', () => {
    const s = focusDone()
    expect(opensHistory(s, byId(s, 'done'))).toBe(true)
  })

  it('an older line, with other messages between it and the release, does not', () => {
    let s = post(monday('11:00'), { id: 'old', from: 'hasu', text: 'Product sync at 11:30.' })
    s = post(s, { id: 'x', from: 'hasu', text: 'Another line.' })
    s = { ...s, messages: [...s.messages, { ...focusDone().messages.find((m) => m.id === 'b')! }] }
    expect(opensHistory(s, byId(s, 'old'))).toBe(false)
    expect(opensHistory(s, byId(s, 'x'))).toBe(true)
    expect(opensHistory(monday('11:00'), { id: 'none', at: 0, from: 'hasu', text: 'x' })).toBe(false)
  })
})

describe('replyAbout: the About chip follows the card (review R4-002)', () => {
  it('names a card still in the day; nothing once it is gone (a restart, an erase)', () => {
    const s = post(monday('10:40'), { id: 'm', from: 'hasu', card: approval('slack') })
    expect(replyAbout(s, 'a')).toBe('Reply to Sam')
    expect(replyAbout(monday('10:40'), 'a')).toBeUndefined()
    expect(replyAbout(s, undefined)).toBeUndefined()
  })
})

describe('homeKey: the arrow keys on the top card (S6)', () => {
  const key = (k: string, more: Partial<KeyboardEvent> = {}) => ({ key: k, repeat: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...more })
  const choice: Card = { kind: 'choice', id: 'c', question: 'Which?', options: [] }
  const open: Card = { kind: 'open', id: 'o', step: 'sleep', ones: [], status: 'open' } as unknown as Card
  const wins: Card = { kind: 'wins', id: 'w', wins: [], parked: [], tomorrow: '', habits: [], status: 'open' }

  it('left dismisses, right is Later', () => {
    expect(homeKey(key('ArrowLeft'), choice)).toBe('dismiss')
    expect(homeKey(key('ArrowRight'), choice)).toBe('later')
  })

  it('nothing for a held key, a modifier, another key, or no card', () => {
    expect(homeKey(key('ArrowLeft', { repeat: true }), choice)).toBeNull()
    expect(homeKey(key('ArrowLeft', { metaKey: true }), choice)).toBeNull()
    expect(homeKey(key('ArrowRight', { shiftKey: true }), choice)).toBeNull()
    expect(homeKey(key('Enter'), choice)).toBeNull()
    expect(homeKey(key('ArrowLeft'), undefined)).toBeNull()
  })

  it('Open and Close the day are never dismissed: left says why they stay, never with a modifier (review R3-001)', () => {
    expect(homeKey(key('ArrowLeft'), open)).toBe('stays')
    expect(homeKey(key('ArrowLeft'), wins)).toBe('stays')
    expect(homeKey(key('ArrowLeft', { metaKey: true }), open)).toBeNull()
    expect(homeKey(key('ArrowLeft', { shiftKey: true }), wins)).toBeNull()
    expect(homeKey(key('ArrowRight'), wins)).toBe('later')
  })
})
