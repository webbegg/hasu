import { currentBlock, stackOf } from '../domain/selectors'
import type { Message, State } from '../domain/types'
import { loopLabel } from './Dock'

/** Complete, in the panel, and from Hasu: a message the user can now read. */
const readable = (m: Message | undefined) => !!m && m.from === 'hasu' && !m.held && !m.streaming

/**
 * What the one Announcer says between two states (S5), built by rules, never by the model:
 * the newest Hasu line that became readable, a new top card ("Hasu asks: …"), a block change
 * ("Now: …"), in that order. A restart or a day load says nothing; a minute tick says nothing.
 */
export const announceOf = (prev: State | undefined, next: State): string => {
  if (!prev) return ''
  const before = new Map(prev.messages.map((m) => [m.id, m]))
  if (prev.messages.length > 0 && !next.messages.some((m) => before.has(m.id))) return ''

  const stack = new Set(stackOf(next).map((c) => c.id))
  const line = next.messages
    .filter((m) => readable(m) && !readable(before.get(m.id)) && !(m.card && stack.has(m.card.id)))
    .map((m) => (m.card ? `Hasu: ${loopLabel(m.card)}` : m.text?.trim()))
    .filter(Boolean)
    .at(-1)

  const top = stackOf(next)[0]
  const card = top && top.id !== stackOf(prev)[0]?.id ? `Hasu asks: ${loopLabel(top)}` : undefined

  const block = currentBlock(next)
  const now = block && block.id !== currentBlock(prev)?.id ? `Now: ${block.title}` : undefined

  return [line, card, now].filter(Boolean).join(' ')
}
