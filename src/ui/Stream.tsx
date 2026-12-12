import { animate, AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isOpen, stackOf } from '../domain/selectors'
import { historyOf, type Since } from './since'
import { passedLine } from '../domain/inbox'
import { hhmm } from '../domain/time'
import type { CardAction, Message, Minute, Notes, State } from '../domain/types'
import { CardView, Chips, IdeaList } from './Cards'
import { cutReply } from './more'
import { loopLabel } from './Dock'
import { CardHead } from './CardHead'
import { Grow } from './Grow'
import { follower } from './follow'
import { Mark } from './Mark'
import { Rich } from './Rich'
import { ScrollArea } from './ScrollArea'

const ease = [0.2, 0.8, 0.2, 1] as const
/** Comes in and goes by its height, so nothing below it jumps. */
const fold = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: 'auto' },
  exit: { opacity: 0, height: 0, transition: { duration: 0.12 } },
  transition: { duration: 0.18, ease },
  style: { overflow: 'hidden' },
} as const

/** What an answer drew on from memory: one quiet line, closed until you open it. */
function NotesLine({ notes }: { notes: Notes }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="notes" ref={box}>
      <button className="notes-line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {notes.label}
        <span className="notes-chev" data-open={open || undefined} aria-hidden>
          ›
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="notes-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.18, ease }}
            // Opened at the bottom of the stream, it would sit under the composer.
            onAnimationComplete={() => box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
          >
            <IdeaList items={notes.items} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Hasu's text, cut short when long (T38): the rest opens under More, once it is all typed. */
export function LongText({ text, done }: { text: string; done: boolean }) {
  const [open, setOpen] = useState(false)
  const { head, rest } = cutReply(text)
  return (
    <>
      <Rich text={head} />
      <AnimatePresence initial={false}>
        {open && rest && (
          <motion.div key="rest" className="msg-rest" {...fold}>
            <Rich text={rest} />
          </motion.div>
        )}
      </AnimatePresence>
      {done && rest && !open && (
        <button className="more" aria-expanded={false} onClick={() => setOpen(true)}>More</button>
      )}
    </>
  )
}

/** Up to 3 taps under Hasu's last line, built by rule (T38). A tap is your next message. */
export function ReplyChips({ chips, onSay }: { chips: string[]; onSay: (text: string) => void }) {
  return (
    <div className="reply-chips" role="group" aria-label="Replies">
      <Chips options={chips.map((c) => [c, c])} act={onSay} />
    </div>
  )
}

/** Which face a message's card shows: a new face crossfades in. */
const slotOf = (m: State['messages'][number], now: number, stacked: Set<string>) => {
  const c = m.card!
  if (m.dismissed !== undefined && isOpen(c)) return 'dismissed'
  if (m.passed !== undefined && isOpen(c)) return 'passed'
  if (m.later && now < m.later.until && isOpen(c)) return 'later'
  if (stacked.has(c.id)) return 'stacked'
  // A choice has no status: picking one settles it.
  const status = 'status' in c ? c.status : 'chosen' in c && c.chosen ? 'chosen' : 'open'
  return `card:${status}`
}

/** A card you let go, that passed, or that is set to Later: one line in History. */
export const isSetAside = (m: Message, now: Minute): boolean =>
  !!m.card && isOpen(m.card) && (m.dismissed !== undefined || m.passed !== undefined || (!!m.later && now < m.later.until))

/** That one line (also the `#cards` gallery's, S10). */
export function SetAsideLine({ m, now }: { m: Message; now: Minute }) {
  if (!m.card || !isSetAside(m, now)) return null
  if (m.dismissed !== undefined)
    return (
      <div className="settled">
        <span className="settled-icon" aria-hidden>
          –
        </span>
        <span className="settled-text">
          Dismissed at {hhmm(m.dismissed)} · {loopLabel(m.card)}
        </span>
      </div>
    )
  if (m.passed !== undefined)
    return (
      <div className="settled">
        <span className="settled-icon" aria-hidden>
          –
        </span>
        <span className="settled-text">
          {passedLine(m)} {loopLabel(m.card)}
        </span>
      </div>
    )
  return (
    <div className="stack-pointer" data-later>
      <span className="loop-dot hollow" />
      <span className="stack-pointer-text">{loopLabel(m.card)}</span>
      <span className="faint">Back at {hhmm(m.later!.until)}</span>
    </div>
  )
}

/**
 * History (T42, S7): the day's transcript, one tap from the home. A card that still waits shows
 * as one line here: it is answered on the home.
 */
/** A Claude call that has taken 10 s or more (S19): the wait text, and Stop. */
export type Wait = { line: string; onStop: () => void }

/** What Hasu is doing now, and from 10 s of waiting on Claude, since when and a Stop button (S19). */
export function LiveText({ activity, wait }: { activity?: string; wait?: Wait }) {
  return (
    <>
      <span className="live-text">{wait?.line ? `${activity} · ${wait.line}` : activity}</span>
      {wait?.line && (
        <button className="live-stop" onClick={wait.onStop}>
          Stop
        </button>
      )}
    </>
  )
}

export function Stream({
  state,
  act,
  flash,
  onBack,
  since,
  wait,
}: {
  state: State
  act: (cardId: string, a: CardAction) => void
  flash: string | null
  /** Back to the home. */
  onBack: () => void
  /** "Since 14:05": above the first message you have not seen, fixed while History is open (S8). */
  since?: Since
  /** A long Claude wait (S19). */
  wait?: Wait
}) {
  const stack = { ids: new Set(stackOf(state).map((c) => c.id)) }
  const scroller = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  // The routine you're in lives in the Now card. The stream only gets it back once it's done.
  const visible = historyOf(state)
  const last = visible.at(-1)
  const live = state.agent.status === 'working' && !!state.agent.activity && !last?.streaming

  // Follow new content only while you're at the bottom. Never yank the page: the first screen
  // opens at the bottom, after that the stream glides down as content grows (180 ms).
  useLayoutEffect(() => {
    const el = scroller.current
    const content = el?.firstElementChild
    if (!el || !content) return
    el.scrollTop = el.scrollHeight
    if (typeof ResizeObserver === 'undefined') return
    // One glide at a time, aimed at the bottom as it is on each frame (follow.ts). You scrolling
    // stops it at once.
    const f = follower(el, () => pinned.current, (o) => animate(0, 1, { duration: 0.18, ease: [0.4, 0, 0.2, 1], ...o }))
    const ro = new ResizeObserver(f.follow)
    ro.observe(content)
    ro.observe(el)
    return () => {
      ro.disconnect()
      f.stop()
    }
  }, [])

  useEffect(() => {
    if (!flash) return
    document.getElementById(`card-${flash}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [flash])

  return (
    <ScrollArea
      viewClassName="scroller"
      viewRef={scroller}
      // Only your own scrolling (wheel, touch, keys, the thumb) unpins the stream; content growing never does.
      onUserScroll={(el) => (pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80)}
      onTouchEnd={(e) => {
        const el = e.currentTarget
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      }}
    >
      <div className="history-head">
        <h2 className="history-title">Today</h2>
        <button className="btn ghost small" onClick={onBack}>
          Back to now <kbd>Esc</kbd>
        </button>
      </div>
      {/* History never speaks: the Announcer does (S5). */}
      <div className="stream" role="log" aria-live="off">
        <AnimatePresence initial={false}>
          {visible.length === 0 && (
            <motion.div key="empty" {...fold}>
              <p className="empty">Nothing needs you. Hasu will speak when something does.</p>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {visible.map((m, i) => {
            const prev = visible[i - 1]
            const gap = !prev ? 'first' : prev.from !== m.from ? 'turn' : m.card || prev.card ? 'card' : 'same'
            // Siblings, not a wrapper, so AnimatePresence still sees each message.
            return [
              since?.id === m.id && (
                <motion.p key="since" className="since num" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.26, ease }}>
                  Since {hhmm(since.at)}
                </motion.p>
              ),
              <motion.div
                key={m.id}
                id={m.card ? `card-${m.card.id}` : undefined}
                className="msg"
                data-from={m.from}
                data-gap={gap}
                data-queued={m.queued || undefined}
                data-flash={flash && m.card?.id === flash ? '' : undefined}
                layout="position"
                initial={{ opacity: 0, y: 8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.26, ease }}
              >
                {m.text !== undefined && m.text !== '' &&
                  (m.from === 'hasu' ? (
                    // Hasu's line grows as it is typed: each new line slides open instead of jumping.
                    <Grow>
                      <div className="msg-text">
                        {m.queued && <span className="queued-tag">Queued</span>}
                        <LongText text={m.text} done={!m.streaming} />
                        {m.streaming && <span className="caret" />}
                      </div>
                    </Grow>
                  ) : (
                    <div className="msg-text">
                      {m.queued && <span className="queued-tag">Queued</span>}
                      <Rich text={m.text} />
                      {m.streaming && <span className="caret" />}
                    </div>
                  ))}
                <AnimatePresence initial={false}>
                  {m.aside && !m.streaming && (
                    <motion.p key="aside" className="aside" {...fold}>
                      {m.aside}
                    </motion.p>
                  )}
                  {m.notes && !m.streaming && (
                    <motion.div key="notes" {...fold}>
                      <NotesLine notes={m.notes} />
                    </motion.div>
                  )}
                </AnimatePresence>
                {m.card && (
                  // A card that settles, is dismissed, waits or joins the stack crossfades, and its
                  // height follows: what comes after never jumps.
                  <Grow>
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.div
                        key={slotOf(m, state.now, stack.ids)}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.12 } }}
                        transition={{ duration: 0.18, ease }}
                        // Keeps the card's margin inside, so lifting the old face out does not shift it.
                        style={{ display: 'flow-root' }}
                      >
                {isSetAside(m, state.now) ? (
                  <SetAsideLine m={m} now={state.now} />
                ) : m.card && stack.ids.has(m.card.id) ? (
                  <button className="stack-pointer" onClick={onBack}>
                    <span className="loop-dot" />
                    <span className="stack-pointer-text">{loopLabel(m.card)}</span>
                    <span className="faint">Waiting</span>
                  </button>
                ) : (
                  m.card && (
                    <>
                      <CardHead message={m} />
                      <CardView card={m.card} act={(a) => act(m.card!.id, a)} now={state.now} />
                    </>
                  )
                )}
                      </motion.div>
                    </AnimatePresence>
                  </Grow>
                )}
                {!m.streaming && m.text && <time className="msg-time num">{hhmm(m.at)}</time>}
              </motion.div>,
            ]
          })}
        </AnimatePresence>
        <AnimatePresence>
          {live && (
            <motion.div
              className="live"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              // Goes by its height too, so the answer that replaces it does not jump.
              exit={{ opacity: 0, height: 0, marginTop: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18, ease }}
            >
              <Mark state="working" size={18} />
              <LiveText activity={state.agent.activity} wait={wait} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ScrollArea>
  )
}
