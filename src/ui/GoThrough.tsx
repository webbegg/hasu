import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { homeKey, laterRefusedLine, UNDO_MS } from '../domain/inbox'
import { canDismiss, isOpen, laterSlot } from '../domain/selectors'
import { hhmm } from '../domain/time'
import type { Card, CardAction, Message, State } from '../domain/types'
import { CardView } from './Cards'
import { CardHead, ReplyButton } from './CardHead'
import { loopLabel } from './Dock'
import { FINISH, finishOn, type Finish } from './finish'
import { focusAfterLeave, inCardKeys } from './keys'
import { LINE, throwOf } from './swipe'

const ease = [0.2, 0.8, 0.2, 1] as const
const exit = [0.4, 0, 1, 1] as const
/** After a throw, two-finger scrolling stays ignored until it has been still this long (macOS inertia). */
const STILL = 250

/** How the top card leaves: thrown left or right, or up after you answered it. */
type Dir = 'left' | 'right' | 'up'

/** The top card: it follows the drag, tilts up to 6°, and shows Dismiss or Later as it nears the line. */
function SwipeCard({
  dir,
  register,
  onDrag,
  onRelease,
  dragged,
  children,
}: {
  dir: Dir
  register: (x: MotionValue<number>) => void
  onDrag: (x: number) => void
  onRelease: (offset: number, velocity: number) => void
  dragged: RefObject<boolean>
  children: ReactNode
}) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-300, 0, 300], [-6, 0, 6])
  const leftHint = useTransform(x, [-LINE, -24], [1, 0])
  const rightHint = useTransform(x, [24, LINE], [0, 1])
  const present = useIsPresent()
  useEffect(() => {
    if (present) register(x)
  }, [present, register, x])
  return (
    <motion.div
      className="go-card"
      custom={dir}
      style={{ x, rotate }}
      drag={present ? 'x' : false}
      dragMomentum={false}
      dragElastic={0.9}
      onPointerDown={() => (dragged.current = false)}
      onDragStart={() => (dragged.current = true)}
      onDrag={() => onDrag(x.get())}
      onDragEnd={(_, info) => {
        onRelease(info.offset.x, info.velocity.x)
        // The click that ends this drag comes first; after it, Enter and Space work again.
        setTimeout(() => (dragged.current = false), 0)
      }}
      // A swipe never presses a card's button: drop the click that ends a drag.
      onClickCapture={(e) => {
        if (!dragged.current) return
        e.stopPropagation()
        e.preventDefault()
        dragged.current = false
      }}
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.26, ease } }}
      variants={{
        gone: (d: Dir) =>
          d === 'up'
            ? { y: -12, opacity: 0, transition: { duration: 0.18, ease: exit } }
            : { x: d === 'left' ? -560 : 560, opacity: 0, transition: { duration: 0.18, ease: exit } },
      }}
      exit="gone"
    >
      <motion.span className="go-stamp" data-side="left" style={{ opacity: leftHint }}>
        Dismiss
      </motion.span>
      <motion.span className="go-stamp" data-side="right" style={{ opacity: rightHint }}>
        Later
      </motion.span>
      {children}
    </motion.div>
  )
}

/**
 * The top waiting card on the home (T42, was the Go through view of T25). Tap to act. Left lets it
 * go, with Undo; right is Later, back at a time from the day. A swipe never does the card's own action.
 */
export function Deck({
  state,
  cards,
  waiting,
  act,
  dismiss,
  undismiss,
  later,
  onLine,
  onClear,
  children,
  keys = true,
  onReply,
  onComposer,
}: {
  /** Focus the composer: after your action empties the home (S7). */
  onComposer?: () => void
  /** Reply on the top card, when its kind offers it. */
  onReply?: (m: Message) => void
  state: State
  cards: Card[]
  /** What shows when nothing waits. */
  children?: ReactNode
  /** The arrow keys work: not while Too much, Focus or History is in front. */
  keys?: boolean
  /** "2 more waiting · next at 16:15", under the card. */
  waiting?: string
  act: (cardId: string, a: CardAction) => void
  dismiss: (cardId: string) => void
  undismiss: (cardId: string) => void
  later: (cardId: string, until: number) => void
  /** The card crossed the swipe line, either way. */
  onLine?: () => void
  /** The last waiting card was handled here. */
  onClear?: () => void
}) {
  const top = cards[0]
  const [dir, setDir] = useState<Dir>('up')
  const [toast, setToast] = useState<{ text: string; undo?: string } | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  // Each card owns its position, so the one leaving and the one arriving never share it.
  // This is the top card's, for the trackpad and for a refused throw.
  const xRef = useRef<MotionValue<number> | null>(null)
  const register = useCallback((v: MotionValue<number>) => (xRef.current = v), [])
  const lock = useRef(0)
  const wheel = useRef<ReturnType<typeof setTimeout>>(undefined)
  const crossed = useRef(false)
  /** After a throw: the trackpad's inertia must stop before the next card listens. */
  const inertia = useRef(false)
  const still = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The pointer moved the card: the click that ends a drag must not press a card button. */
  const dragged = useRef(false)
  /** The finish sound's state (`finish.ts`): the last top card and the one you answered or set to Later. */
  const finish = useRef<Finish>(FINISH)
  const forward = (id: string | null) => (finish.current = { ...finish.current, forward: id })
  /** The top card you just answered, dismissed or set to Later: when it leaves, focus follows (S7). */
  const mine = useRef<{ id: string; at: number } | null>(null)
  const deckRef = useRef<HTMLElement>(null)

  useEffect(
    () => () => {
      clearTimeout(wheel.current)
      clearTimeout(still.current)
    },
    [],
  )

  const slot = top ? laterSlot(state, top) : null
  const refusedLater = top ? laterRefusedLine(state, top.id) : undefined
  // Later is refused exactly when `laterRefusedLine` says why; otherwise the slot is a time.
  const canLater = !!top && refusedLater === undefined && slot !== null
  const canDrop = !!top && canDismiss(top)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.undo ? UNDO_MS : 2400)
    return () => clearTimeout(t)
  }, [toast])

  // The finish sound: once, and only when your own answer or Later emptied what waits (`finishOn`).
  useEffect(() => {
    const r = finishOn(finish.current, top?.id)
    finish.current = r.f
    if (r.play) onClear?.()
  }, [top?.id, onClear])

  // After your action: once the card has left, focus goes to the deck when another waits, else the
  // composer (`focusAfterSettle`). An answer that keeps the card on top (a next step) moves nothing.
  useEffect(() => {
    const was = mine.current
    if (!was) return
    mine.current = null
    const to = focusAfterLeave(was, top, performance.now())
    if (to === 'deck') deckRef.current?.focus({ preventScroll: true })
    else if (to === 'composer') onComposer?.()
  }, [state.messages, top, onComposer])

  // A new top card: nothing refused, the line not crossed.
  useEffect(() => {
    crossed.current = false
    setRefused(null)
  }, [top?.id])

  const go = useCallback(
    (d: Dir) => {
      if (!top || performance.now() < lock.current) return
      const no =
        d === 'right' && refusedLater
          ? refusedLater
          : d === 'left' && !canDrop
            ? 'Open and Close the day stay until they are done.'
            : null
      if (no) {
        setRefused(no)
        if (xRef.current) animate(xRef.current, 0, { duration: 0.18, ease })
        return
      }
      lock.current = performance.now() + 400
      forward(d === 'right' ? top.id : null)
      setDir(d)
      if (d === 'left') {
        mine.current = { id: top.id, at: performance.now() }
        dismiss(top.id)
        setToast({ text: `Dismissed · ${loopLabel(top)}`, undo: top.id })
      } else if (slot !== null) {
        mine.current = { id: top.id, at: performance.now() }
        later(top.id, slot)
        setToast({ text: `Later · back at ${hhmm(slot)}` })
      }
    },
    [top, canLater, canDrop, refusedLater, dismiss, later, slot],
  )

  const settle = useCallback(
    (offset: number, velocity: number, wheel = false) => {
      const side = throwOf(offset, velocity)
      if (side && wheel) {
        // Ignore the swipe's coasting, and listen again once the trackpad has been still.
        inertia.current = true
        clearTimeout(still.current)
        still.current = setTimeout(() => (inertia.current = false), STILL)
      }
      if (side) go(side)
      else if (xRef.current) animate(xRef.current, 0, { duration: 0.18, ease })
    },
    [go],
  )

  const watchLine = (v: number) => {
    const over = Math.abs(v) > LINE
    if (over && !crossed.current) onLine?.()
    crossed.current = over
  }

  // Arrow keys (homeKey): left lets it go, right is Later. One press, one card. Not while you type.
  // Left on Open or Close says why it stays.
  useEffect(() => {
    if (!keys) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      const k = homeKey(e, top, inCardKeys(e.target))
      // 'stays': left on Open or Close, which `go` refuses with its reason.
      if (k) go(k === 'later' ? 'right' : 'left')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, top, keys])

  const message = top ? state.messages.find((m) => m.card?.id === top.id) : undefined

  return (
    <section className="deck" aria-label="What waits" tabIndex={-1} ref={deckRef}>
      <div
        className="go-deck"
        // Two fingers on the trackpad: the card follows, and letting go decides.
        onWheel={(e) => {
          if (inertia.current) {
            // The swipe that threw the last card is still coasting: wait until the trackpad is still.
            clearTimeout(still.current)
            still.current = setTimeout(() => (inertia.current = false), STILL)
            return
          }
          const x = xRef.current
          if (!top || !x || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || performance.now() < lock.current) return
          x.set(x.get() - e.deltaX)
          watchLine(x.get())
          clearTimeout(wheel.current)
          wheel.current = setTimeout(() => settle(x.get(), 0, true), 140)
        }}
      >
        {cards[1] && <div className="go-behind" aria-hidden />}
        <AnimatePresence custom={dir} initial={false}>
          {!top && (
            <motion.div key="empty" className="deck-empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease, delay: 0.12 }}>
              {children}
            </motion.div>
          )}
          {top && (
            <SwipeCard key={top.id} dir={dir} register={register} onDrag={watchLine} onRelease={settle} dragged={dragged}>
              {message && <CardHead message={message} />}
              <CardView
                card={top}
                act={(a) => {
                  setDir('up')
                  forward(top.id)
                  mine.current = { id: top.id, at: performance.now() }
                  act(top.id, a)
                }}
                now={state.now}
              />
            </SwipeCard>
          )}
        </AnimatePresence>
      </div>

      {top && (
        <div className="deck-under">
          {waiting && <p className="deck-waiting num">{waiting}</p>}
          <div className="go-actions">
            <button className="btn ghost small" aria-disabled={!canDrop} onClick={() => go('left')}>
              <kbd>←</kbd> Dismiss
            </button>
            {message && onReply && <ReplyButton message={message} onReply={onReply} />}
            <button className="btn ghost small" aria-disabled={!canLater} onClick={() => go('right')}>
              {canLater && slot !== null ? `Later · ${hhmm(slot)}` : 'Later'} <kbd>→</kbd>
            </button>
          </div>
        </div>
      )}

      <div className="go-toast" aria-live="polite" data-announce>
        <AnimatePresence mode="wait">
          {refused && top ? (
            <motion.span key="refused" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease }}>
              {refused}
            </motion.span>
          ) : (
            toast && (
              <motion.span key={toast.text} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease }}>
                {toast.text}
                {toast.undo && (
                  <button
                    className="go-undo"
                    onClick={() => {
                      const id = toast.undo!
                      const card = state.messages.find((m) => m.card?.id === id)?.card
                      const newer = state.messages.some(
                        (m) => m.card?.kind === 'nudge' && m.card.id !== id && m.dismissed === undefined && isOpen(m.card),
                      )
                      if (card?.kind === 'nudge' && newer) {
                        setToast({ text: 'A newer one is open, so this one stays dismissed.' })
                        return
                      }
                      setDir('up')
                      forward(null)
                      undismiss(id)
                      setToast(null)
                    }}
                  >
                    Undo
                  </button>
                )}
              </motion.span>
            )
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}
