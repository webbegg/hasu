import { isOpen, pausedNow } from './selectors'
import { noticesOf } from './settings'
import type { Message, Minute, NoticeKind, State } from './types'

/** `at` falls inside one of the day's quiet hours blocks. */
const inQuiet = (s: Pick<State, 'blocks'>, at: Minute) => (s.blocks ?? []).some((b) => b.kind === 'quiet' && b.start <= at && at < b.end)

/**
 * Whether an urgent card or line of this kind may come as a notice: notices on, not inside a pause,
 * and its kind not turned off (T39). No kind (a reminder you set): it comes whenever notices are on.
 * `at`, the message's own minute: in quiet hours only the end of the day and reminders come (S23).
 */
export const noticeAllowed = (s: Pick<State, 'notices' | 'pause' | 'now' | 'blocks'>, about: NoticeKind | undefined, at?: Minute): boolean => {
  const n = noticesOf(s)
  if (at !== undefined && about !== undefined && about !== 'dayEnd' && inQuiet(s, at)) return false
  // A damaged saved `off` (not a list) is read as none.
  return n.on && !pausedNow(s) && !(about && Array.isArray(n.off) && n.off.includes(about))
}

/**
 * The one message that comes to you as a notice while the panel is hidden (T31): the newest
 * urgent one from Hasu, a line or a card that waits for you. Only the newest: an older one is
 * never shown after it, it waits in Hasu. Once handled (answered or sent back in the notice, or
 * seen in the open panel) it never comes again. `showing`: the one on screen now, which stays
 * while its card settles in place. None at all with notices off; none of a kind turned off (T39).
 */
export const noticeOf = (s: State, showing?: string): Message | undefined => {
  // (`settled` below keeps a change of notice settings or a pause's end from bringing an older one back.)
  // Notices off (T35): everything waits in Hasu.
  if (!noticesOf(s).on || pausedNow(s)) return undefined
  const m = s.messages.findLast((x) => x.from === 'hasu' && x.urgent && noticeAllowed(s, x.about, x.shown ?? x.at))
  if (!m || m.noticed || m.streaming || m.dismissed !== undefined || m.passed !== undefined) return undefined
  if (m.later && m.later.until > s.now) return undefined
  if (m.card ? !isOpen(m.card) && m.id !== showing : !m.text) return undefined
  return m
}

/**
 * After notices change (all or one kind) or a pause ends: every urgent one waiting is handled,
 * except `keep`, the notice on screen, so nothing comes late as a notice (T35, T39). One you set
 * aside for Later (you asked for it again), one still being typed, and a card already answered
 * (settling in place, it never comes as a new notice) keep their state.
 */
export const settled = (s: State, keep?: string): Message[] => {
  const late = (m: Message) =>
    m.from === 'hasu' && m.urgent && !m.noticed && !m.streaming && m.id !== keep && !m.later && (!m.card || isOpen(m.card))
  return s.messages.some(late) ? s.messages.map((m) => (late(m) ? { ...m, noticed: true } : m)) : s.messages
}
