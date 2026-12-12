import { canDismiss, currentBlock, isOpen, LATER_MAX, LATER_REFUSED, laterRefusal, nextBlock, stackOf, timeOf } from './selectors'
import { at as minute, hhmm } from './time'
import type { Card, Message, Minute, State, Step } from './types'

/**
 * What a card asks of you (S2), set by Hasu's rules, never by the model.
 * do: waits for a decision. know: informs, never waits, never counted. routine: comes at its own time.
 */
export type Intent = 'do' | 'know' | 'routine'

/** One intent per kind. A new kind without an intent fails typecheck. */
export const INTENT: Record<Card['kind'], Intent> = {
  approval: 'do',
  choice: 'do',
  plan: 'do',
  transition: 'do',
  nudge: 'do',
  insight: 'do',
  check: 'do',
  brief: 'know',
  ideas: 'know',
  memory: 'know',
  answer: 'know',
  open: 'routine',
  wins: 'routine',
  checklist: 'routine',
}

export const intentOf = (card: Card): Intent => INTENT[card.kind]

const WORD: Record<Intent, string> = { do: 'Do', know: 'Know', routine: 'Routine' }
const SERVICE = { slack: 'Slack', github: 'GitHub', mail: 'Mail' } as const

/** Where a card came from: the service for a drafted message, otherwise Hasu's rules. */
export const sourceOf = (card: Card): string => (card.kind === 'approval' ? SERVICE[card.service] : 'Hasu')

/** "Do · Slack · 10:40": intent, source, the time it came. None for a line without a card. */
export const headerOf = (m: Message): string | undefined =>
  m.card ? `${WORD[intentOf(m.card)]} · ${m.source ?? sourceOf(m.card)} · ${hhmm(m.at)}` : undefined

/** What Hasu's rules put on a card when it is posted (S3). */
export type Envelope = { source: string; why?: string; expires?: Minute }

/** The end of the block you are in now, if any. */
const blockEnd = (s: State): Minute | undefined => currentBlock(s)?.end

const sooner = (a: Minute | undefined, b: Minute | undefined) => (a === undefined ? b : b === undefined ? a : Math.min(a, b))

const tooMuchAt = (s: State, id: string | undefined) => {
  const r = id === undefined ? undefined : s.reliefs.find((x) => x.id === id)
  return r ? `After Too much at ${hhmm(r.at)}.` : undefined
}

const whyOf = (card: Card, s: State, at: Minute): string | undefined => {
  switch (card.kind) {
    case 'open':
      return 'Your day starts.'
    case 'wins':
      return `The day ends at ${hhmm(s.blocks.find((b) => b.kind === 'shutdown')?.start ?? minute('21:30'))}.`
    case 'checklist':
      return `Due at ${hhmm(card.due)}.`
    case 'transition':
      return `Leave at ${hhmm(card.at)}.`
    case 'plan':
      return 'Work starts.'
    case 'approval':
      return `Drafted at ${hhmm(at)}. Nothing is sent until you tap ${card.verb}.`
    case 'brief':
      return shrunk(card) ? tooMuchAt(s, card.id.slice('shrink-'.length)) : `Starts at ${hhmm(card.at)}.`
    case 'nudge':
      return card.why
    case 'insight': {
      // A stale offer's pattern is not shown any more: its days are the journal's (S20).
      const days = card.stale ? s.journalDays : s.patterns.find((p) => p.id === card.patternId)?.days
      return days ? `From ${days} days in memory.` : undefined
    }
    case 'check':
      return tooMuchAt(s, card.reliefId)
    case 'choice':
    case 'ideas':
    case 'memory':
    case 'answer':
      return undefined
  }
}

/** "Today, smaller", from Too much (`relief.ts` `choseSteps`): it answers your tap. */
const shrunk = (card: Card) => card.kind === 'brief' && card.id.startsWith('shrink-')

const expiresOf = (card: Card, s: State): Minute | undefined => {
  if (card.kind === 'nudge') return blockEnd(s)
  if (intentOf(card) !== 'know' || shrunk(card)) return undefined
  return card.kind === 'brief' ? sooner(card.at, blockEnd(s)) : blockEnd(s)
}

/**
 * The envelope of a card posted now (`s.now`) that came at `at` (S3): source, why now, expiry.
 * Know cards here are unprompted; `post` drops the expiry of one that answers you.
 */
export const envelopeOf = (card: Card, s: State, at: Minute = s.now): Envelope => {
  const why = whyOf(card, s, at)
  const expires = expiresOf(card, s)
  return { source: sourceOf(card), ...(why ? { why } : {}), ...(expires !== undefined ? { expires } : {}) }
}

/**
 * Hasu's envelope on one of its messages, now (S3): in `post`, and again in `release` so a held
 * message counts its expiry from the block it is released in. Whatever envelope it came with goes.
 * Lines leave at the end of the block; a line or know card that answers you never expires.
 */
export const stamp = (m: Message, s: State): Message => {
  if (m.from !== 'hasu') return m
  const { source: _source, why: _why, expires: _expires, ...rest } = m
  const env: Partial<Envelope> = m.card ? envelopeOf(m.card, s, m.at) : { expires: blockEnd(s) }
  if (m.reply && (!m.card || intentOf(m.card) === 'know')) delete env.expires
  if (env.expires === undefined) delete env.expires
  return { ...rest, ...env }
}

/**
 * The line slot (S4): the newest of Hasu's lines and know cards, prompted or not. Do and routine
 * cards go to the stack. What focus released stays behind the "Block done" line that came before
 * it; a tap there opens it in History. A replaced line never comes back: when the newest one
 * expires, the slot is empty until the next.
 */
export const lineSlotOf = (s: State): Message | undefined => {
  const newest = s.messages.findLast((m) => m.from === 'hasu' && !m.held && !m.released && (!m.card || intentOf(m.card) === 'know'))
  return newest && (newest.expires === undefined || s.now < newest.expires) ? newest : undefined
}

/** A do card still waiting at its expiry passes then (S5). Know cards never pass; held ones wait for their release. */
export const passes = (m: Message, now: Minute): boolean =>
  !!m.card &&
  intentOf(m.card) === 'do' &&
  m.expires !== undefined &&
  now >= m.expires &&
  m.passed === undefined &&
  m.dismissed === undefined &&
  !m.held &&
  isOpen(m.card)

/** "Passed at 16:15.": how a passed card settles, with no blame. */
export const passedLine = (m: Message): string | undefined => (m.passed === undefined ? undefined : `Passed at ${hhmm(m.passed)}.`)

/** How long Undo stays after a dismiss on the home (S6). */
export const UNDO_MS = 5000

/** What the home shows (S6), top to bottom, under the Now strip. */
export type Home = {
  /** The top waiting card, whole. */
  top?: Card
  /** "2 more waiting · next at 16:15": none when the top card is the only one. */
  waiting?: string
  /** The line slot: Hasu's newest line or know card, or its reply to you. */
  line?: Message
  /** Do and routine cards from today that no longer wait. */
  handled: number
  handledLine?: string
  /** With nothing waiting: "Nothing needs you." and "Next: Pickup at 16:15." */
  empty?: string
  next?: string
}

/** No longer waits: answered, skipped, muted, lapsed, auto-saved, dismissed or passed. Later is not handled. */
const handled = (m: Message): boolean =>
  !!m.card && intentOf(m.card) !== 'know' && !m.held && (!isOpen(m.card) || m.dismissed !== undefined || m.passed !== undefined)

/** The home, by rule (S6): the top card, what else waits, the line slot, what was handled. */
export const homeOf = (s: State): Home => {
  const [top, ...rest] = stackOf(s)
  const next = rest.map(timeOf).filter((t): t is number => t !== undefined).sort((a, b) => a - b)[0]
  const done = s.messages.filter(handled).length
  const block = nextBlock(s)
  return {
    top,
    ...(rest.length ? { waiting: `${rest.length} more waiting${next !== undefined ? ` · next at ${hhmm(next)}` : ''}` } : {}),
    line: lineSlotOf(s),
    handled: done,
    ...(done ? { handledLine: `Earlier today: ${done} handled` } : {}),
    ...(top ? {} : { empty: 'Nothing needs you.', ...(block ? { next: `Next: ${block.title} at ${hhmm(block.start)}.` } : {}) }),
  }
}

type Key = Pick<KeyboardEvent, 'key' | 'repeat' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/**
 * The arrow keys on the top card (S6): left dismisses, right is Later. One press, one card: never a
 * held key or one with a modifier, and Open and Close are never dismissed.
 */
export const homeKey = (e: Key, top: Card | undefined, inside = false): 'dismiss' | 'stays' | 'later' | null => {
  // Focus inside a card that owns its keys (a choice): its arrows are its own (S7).
  if (!top || inside || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null
  // Open and Close: left only says why they stay.
  if (e.key === 'ArrowLeft') return canDismiss(top) ? 'dismiss' : 'stays'
  return e.key === 'ArrowRight' ? 'later' : null
}

/**
 * "Open ›" on the line slot (S4): only on the line right before what a focus block released (the
 * "Block done" line), which opens those messages in History.
 */
export const opensHistory = (s: State, m: Message): boolean => {
  const i = s.messages.findIndex((x) => x.id === m.id)
  return i >= 0 && !!s.messages[i + 1]?.released
}

/** The About chip's title for the card you reply about, while that card is still in the day. */
export const replyAbout = (s: State, cardId: string | undefined): string | undefined => {
  const card = cardId === undefined ? undefined : s.messages.find((m) => m.card?.id === cardId)?.card
  return card && replyTitle(card)
}

/** Why Later is refused for this card now, or nothing when it is offered. */
export const laterRefusedLine = (s: State, cardId: string): string | undefined => {
  const m = s.messages.find((x) => x.card?.id === cardId)
  if (!m?.card) return undefined
  const refusal = laterRefusal(s, m.card)
  if (refusal) return LATER_REFUSED[refusal]
  return (m.later?.times ?? 0) >= LATER_MAX ? 'Later twice already. Do it or dismiss it.' : undefined
}

/**
 * Reply on a card (S7): offered on approval, choice, brief and answer cards, named by the card's
 * title (an answer's title, else its first row). Nothing for other kinds.
 */
export const replyTitle = (card: Card): string | undefined => {
  switch (card.kind) {
    case 'approval':
    case 'brief':
      return card.title
    case 'choice':
      return card.question
    case 'answer':
      return card.title ?? card.rows[0]?.text
    default:
      return undefined
  }
}

/** What a reply sends: your text and the card it is about. It settles nothing. */
export const replyPayload = (text: string, m: Message): { text: string; regarding?: string } => ({ text, ...(m.card ? { regarding: m.card.id } : {}) })

/** The line the brief gets for the card you reply about: "The user replies about: Do · Slack · 10:40 Reply to Sam." */
export const replyContext = (m: Message): string | undefined => {
  const head = headerOf(m)
  const title = m.card && replyTitle(m.card)
  if (!head || !title) return undefined
  return `The user replies about: ${head} ${title}${/[.?]$/.test(title) ? '' : '.'}`
}

/** Every line and card of one answer to you is a reply (S4). */
export const asReplies = (steps: Step[]): Step[] => steps.map((x) => (x.type === 'say' || x.type === 'card' ? { ...x, reply: true } : x))

/**
 * The messages of one `say` or `card` step, read when it plays: the line, then the card. Each
 * carries the step's `urgent`, `about` and `reply`. Other steps make no message.
 */
export const messagesOf = (step: Step, s: State, ids: () => string): Message[] => {
  if (step.type !== 'say' && step.type !== 'card') return []
  const base = {
    at: s.now,
    from: 'hasu' as const,
    ...(step.urgent ? { urgent: true } : {}),
    ...(step.about ? { about: step.about } : {}),
    ...(step.reply ? { reply: true as const } : {}),
  }
  const text = typeof step.text === 'function' ? step.text(s) : step.text
  if (step.type === 'card') return [...(text ? [{ id: ids(), text, ...base }] : []), { id: ids(), card: step.card, ...base }]
  return [{ id: ids(), text, ...base, ...(step.notes ? { notes: step.notes } : {}), ...(step.aside ? { aside: step.aside } : {}) }]
}
