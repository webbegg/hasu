import { hhmm } from './time'
import type { Block, Card, Message, Minute, State } from './types'

export const currentBlock = (s: State): Block | undefined => s.blocks.find((b) => s.now >= b.start && s.now < b.end)

export const nextBlock = (s: State): Block | undefined => {
  const i = s.blocks.findIndex((b) => s.now >= b.start && s.now < b.end)
  return i >= 0 ? s.blocks[i + 1] : undefined
}

export const minutesLeft = (s: State): number => {
  const b = currentBlock(s)
  return b ? b.end - s.now : 0
}

export const progress = (s: State): number => {
  const b = currentBlock(s)
  return b ? Math.min(1, Math.max(0, (s.now - b.start) / (b.end - b.start))) : 0
}

/** A card that waits for a decision or a routine you are in. */
export const isOpen = (c: Card): boolean => {
  switch (c.kind) {
    case 'choice':
      return !c.chosen
    case 'checklist':
    case 'plan':
    case 'approval':
    case 'transition':
    case 'wins':
    case 'open':
    case 'check':
    case 'insight':
      return c.status === 'open'
    case 'nudge':
      return c.status === 'open' || c.status === 'asked'
    case 'brief':
    case 'ideas':
    case 'memory':
    // A model-built card offers, it never waits: no open loop.
    case 'answer':
      return false
  }
}

/** Dismissed, or Later and not yet back. */
export const setAside = (m: Message, now: Minute): boolean => m.dismissed !== undefined || m.passed !== undefined || (!!m.later && now < m.later.until)

export const openCards = (s: State): Card[] =>
  s.messages.filter((m) => m.card && !m.held && !setAside(m, s.now) && isOpen(m.card)).map((m) => m.card as Card)

/** Open and Close the day stay until done: the day needs them. Everything else can be let go. */
export const canDismiss = (c: Card): boolean => c.kind !== 'open' && c.kind !== 'wins'

/** Later, at most this many times per card: then it is do it or drop it. */
export const LATER_MAX = 2

/**
 * When Later brings a card back: the end of this block, else of the next one, else in 1 h.
 * One time, no menu. A card with its own time comes back 5 min before it; too close, no Later.
 * Never past the end of the day: a new day starts clean.
 */
export const laterSlot = (s: State, card?: Card): Minute | null => {
  const soon = s.now + 10
  const i = s.blocks.findIndex((b) => s.now >= b.start && s.now < b.end)
  const ends = i < 0 ? [] : [s.blocks[i].end, s.blocks[i + 1]?.end].filter((t): t is number => t !== undefined)
  const slot = ends.find((t) => t >= soon) ?? s.now + 60
  if (slot >= 24 * 60) return null
  const own = card && timeOf(card)
  if (own === undefined || own === null) return slot
  const before = own - 5
  return before < s.now + 5 ? null : Math.min(slot, before)
}

/**
 * Why Later is not offered (S3): the slot is past the end of the day, the card's own time already
 * went by, or it is under 10 minutes away.
 */
export const laterRefusal = (s: State, card?: Card): 'close' | 'past' | 'dayEnd' | null => {
  if (laterSlot(s, card) !== null) return null
  if (laterSlot(s) === null) return 'dayEnd'
  const own = card && timeOf(card)
  return typeof own === 'number' && own < s.now ? 'past' : 'close'
}

/** The line for each reason Later is not offered. */
export const LATER_REFUSED: Record<'close' | 'past' | 'dayEnd', string> = {
  close: 'It is within 10 minutes. Do it or dismiss it.',
  past: 'Its time went by. Do it or dismiss it.',
  dayEnd: 'The day ends before Later. Do it or dismiss it.',
}

export const needsYou = (s: State): number => openCards(s).length

/** Open cards other than the routine already shown in the Now card. */
export const loops = (s: State): Card[] => {
  const nowId = currentBlock(s)?.id
  return openCards(s).filter((c) => !(c.kind === 'checklist' && c.id === nowId))
}

/** The time a card is about, when it has one: leave at, routine due. */
export const timeOf = (c: Card): number | undefined => (c.kind === 'transition' ? c.at : c.kind === 'checklist' ? c.due : undefined)

/**
 * Waiting cards as a stack, top first, by rule (docs/research/card-stack.md): cards with a
 * time first, the soonest first, then the newest. Never ordered by the model.
 */
export const stackOf = (s: State): Card[] => {
  const open = loops(s).reverse()
  const timed = open.filter((c) => timeOf(c) !== undefined).sort((a, b) => timeOf(a)! - timeOf(b)!)
  return [...timed, ...open.filter((c) => timeOf(c) === undefined)]
}

/** Two or more waiting cards gather into a stack. */
export const STACK_MIN = 2

export const stackLabel = (s: State): string => {
  const cards = stackOf(s)
  const next = cards.map(timeOf).find((t) => t !== undefined)
  return `${cards.length} waiting${next !== undefined ? ` · next at ${hhmm(next)}` : ''}`
}

/** Things that waited. A line that only introduces the card after it counts with that card. */
export const heldCount = (s: State): number => {
  const held = s.messages.filter((m) => m.held)
  return held.filter((m, i) => m.card || !held[i + 1]?.card).length
}

/** Inside a pause until a time (T39). A damaged saved pause (not a minute of today) holds nothing. */
export const pausedNow = (s: Pick<State, 'pause' | 'now'>): boolean => {
  const until = s.pause?.until
  return typeof until === 'number' && until < 24 * 60 && s.now < until
}

export const findCard = (s: State, id: string): Card | undefined => s.messages.find((m) => m.card?.id === id)?.card
