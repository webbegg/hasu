import { currentBlock } from '../domain/selectors'
import type { Message, Minute, State } from '../domain/types'

/**
 * What History lists: not what is held in focus, and not the open routine of the block you are in,
 * which lives in the Now card until it is done.
 */
export const historyOf = (state: State): Message[] => {
  const nowId = currentBlock(state)?.id
  return state.messages.filter((m) => !m.held && !(m.card?.kind === 'checklist' && m.card.status === 'open' && m.card.id === nowId))
}

export type Since = { id: string; at: Minute }

/**
 * "Since 14:05" (S8): the first Hasu message you have not seen, in the list History renders. It
 * arrived after `lastSeen`: its minute is `shown` for a message held in focus (its release), else
 * `at`. Your own messages are never unseen. A message in the same minute as `lastSeen` counts as
 * seen: minutes are all Hasu keeps (review F116).
 */
export const sinceOf = (messages: Message[], lastSeen: Minute | undefined): Since | undefined => {
  if (lastSeen === undefined) return undefined
  const m = messages.find((x) => x.from === 'hasu' && !x.held && (x.shown ?? x.at) > lastSeen)
  return m && { id: m.id, at: m.shown ?? m.at }
}

/** A day load in the same session (a restart, the midnight reset) forgets `lastSeen` (F110). */
export const lastSeenAfter = (prev: State, next: State, lastSeen: Minute | undefined): Minute | undefined => {
  if (prev.messages.length === 0) return lastSeen
  const ids = new Set(next.messages.map((m) => m.id))
  return prev.messages.some((m) => ids.has(m.id)) ? lastSeen : undefined
}
