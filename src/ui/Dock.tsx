import { AnimatePresence, motion } from 'motion/react'
import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pausedNow } from '../domain/selectors'
import { hhmm } from '../domain/time'
import type { Card, State } from '../domain/types'
import { ArrowUp } from './icons'
import { Grow } from './Grow'
import { sendKey } from './send-key'

const ease = [0.2, 0.8, 0.2, 1] as const

/** WebKit before Safari 26 (the Mac app's view) has no `field-sizing`, so there the composer grows by script. */
const sizesItself = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')
const fit = (el: HTMLTextAreaElement | null) => {
  if (!el || sizesItself) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

/** The pause pill (T39): until when, only while paused. A tap says "resume". */
export const pausePill = (s: Pick<State, 'pause' | 'now'>): string | null => (pausedNow(s) && s.pause ? `Paused until ${hhmm(s.pause.until)}` : null)

export const loopLabel = (c: Card) => {
  switch (c.kind) {
    case 'checklist':
      return `${c.title} · ${c.items.filter((i) => !i.done).length} left`
    case 'plan':
      return c.title
    case 'approval':
      return c.title
    case 'choice':
      return c.question
    case 'transition':
      return c.title
    case 'brief':
    case 'ideas':
    case 'memory':
      return c.title
    case 'wins':
      return 'Close the day'
    case 'open':
      return 'Open the day'
    case 'check':
      return c.step === 'why' ? 'What came before?' : 'Did it help?'
    case 'insight':
      return 'Keep this?'
    case 'nudge':
      return c.status === 'asked' ? 'Did it help?' : 'One small thing'
  }
}

/** The parked list takes Esc only when nothing is in front of it: an overlay or Too much keep the app's Esc order. */
export const parkedTakesEsc = (s: Pick<State, 'overlay' | 'relief'>) => s.overlay === 'none' && !s.relief

type Props = {
  state: State
  onSend: (t: string) => void
  /** Reply on a card (T42, S7): "About: <title>" above the composer, and how to drop it. */
  about?: string
  onDropAbout?: () => void
  /** Let one parked thought go. */
  onUnpark: (id: string) => void
}

/** The pause and parked pills, and the composer. Waiting cards are the home itself (T42). The composer is never locked. */
export const Dock = forwardRef<HTMLTextAreaElement, Props>(function Dock({ state, onSend, onUnpark, about, onDropAbout }, ref) {
  const [text, setText] = useState('')
  const [showParked, setShowParked] = useState(false)
  // Esc closes the parked list when it is in front (caught first, so that Esc does nothing else).
  // With an overlay or Too much in front, the list closes and the app's Esc order runs as usual.
  const front = parkedTakesEsc(state)
  useEffect(() => {
    if (showParked && !front) setShowParked(false)
  }, [showParked, front])
  useEffect(() => {
    if (!showParked || !front) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setShowParked(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [showParked, front])
  // Once the last one is let go, the list is closed: the next parked thought must not pop it open.
  const anyParked = state.parked.length > 0
  useEffect(() => {
    if (!anyParked) setShowParked(false)
  }, [anyParked])
  const pause = pausePill(state)
  const busy = state.agent.status === 'working'
  const own = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => fit(own.current), [text])
  // One stable ref for both: an inline callback would detach and reattach on every render.
  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      own.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) ref.current = el
    },
    [ref],
  )

  const submit = () => {
    if (!text.trim()) return
    onSend(text)
    setText('')
  }

  return (
    <div className="dock">
      {/* The row grows and shrinks smoothly as pills come, go or wrap: the composer never jumps. */}
      <Grow>
      <div className="loops">
        <AnimatePresence initial={false}>
          {pause && (
            <motion.button
              key="pause"
              layout
              className="loop"
              aria-label={`${pause}. Resume`}
              onClick={() => onSend('resume')}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18, ease }}
            >
              <span className="loop-dot hollow" />
              <span className="num">{pause} · Resume</span>
            </motion.button>
          )}
          {about && (
            <motion.span
              key="about"
              layout
              className="loop about"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18, ease }}
            >
              About: {about}
              <button className="about-drop" aria-label="Not about this card" onClick={onDropAbout}>
                ×
              </button>
            </motion.span>
          )}
          {state.parked.length > 0 && (
            <motion.button
              key="parked"
              layout
              className="loop parked"
              aria-expanded={showParked}
              onClick={() => setShowParked((v) => !v)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18, ease }}
            >
              <span className="loop-dot hollow" />
              <span className="num">{state.parked.length} parked</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      </Grow>
      <AnimatePresence>
        {showParked && state.parked.length > 0 && (
          <motion.ul
            className="parked-list"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.12 } }}
            transition={{ duration: 0.18, ease }}
          >
            <AnimatePresence initial={false}>
              {state.parked.map((p) => (
                <motion.li key={p.id} exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }} transition={{ duration: 0.18, ease }}>
                  <span className="num faint">{hhmm(p.at)}</span>
                  <span className="parked-text">{p.text}</span>
                  <button className="parked-remove" aria-label={`Remove ${p.text}`} onClick={() => onUnpark(p.id)}>
                    Remove
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      </AnimatePresence>
      <form
        className="composer"
        data-busy={busy || undefined}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          ref={setRef}
          rows={1}
          value={text}
          placeholder={busy ? "Add to what I'm doing…" : 'Tell Hasu…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (sendKey(e.nativeEvent)) {
              e.preventDefault()
              submit()
            }
          }}
        />
        {/* Always in place, so the text never re-wraps when it appears; it fades in once there is text. */}
        <motion.button
          type="submit"
          className="send"
          aria-label="Send"
          disabled={!text.trim()}
          aria-hidden={!text.trim() || undefined}
          tabIndex={text.trim() ? undefined : -1}
          initial={false}
          animate={text.trim() ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
          transition={{ duration: text.trim() ? 0.18 : 0.12, ease }}
          style={{ pointerEvents: text.trim() ? undefined : 'none' }}
        >
          <ArrowUp />
        </motion.button>
      </form>
    </div>
  )
})
