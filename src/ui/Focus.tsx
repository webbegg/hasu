import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { heldCount } from '../domain/selectors'
import { duration, hhmm } from '../domain/time'
import type { State } from '../domain/types'
import { Rich } from './Rich'
import { trap } from './trap'

const ease = [0.2, 0.8, 0.2, 1] as const
const R = 118
const C = 2 * Math.PI * R

/** Full screen, one task, a draining ring. Thoughts get parked, not followed. */
export function Focus({
  state,
  onPark,
  onHide,
  onEnd,
}: {
  state: State
  onPark: (t: string) => void
  onHide: () => void
  onEnd: () => void
}) {
  const f = state.focus!
  const block = state.blocks.find((b) => b.id === f.blockId)
  const total = f.endsAt - f.startedAt
  const left = Math.max(0, f.endsAt - state.now)
  const remaining = total ? left / total : 0
  const held = heldCount(state)
  const [text, setText] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <motion.div
      className="focus"
      role="dialog"
      aria-modal
      aria-label="Focus"
      onKeyDown={trap}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
      transition={{ duration: 0.26, ease }}
    >
      <div className="focus-top">
        <AnimatePresence>
          {held > 0 && (
            <motion.span className="focus-held" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease }}>
              <span className="num">{held}</span> waiting · you'll see {held === 1 ? 'it' : 'them'} at {hhmm(f.endsAt)}
            </motion.span>
          )}
        </AnimatePresence>
        <button className="btn ghost small" onClick={onHide}>
          Hide <kbd>Esc</kbd>
        </button>
      </div>

      <motion.div className="focus-center" initial={{ scale: 0.97, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.26, ease }}>
        <div className="ring">
          <svg viewBox="0 0 260 260" aria-hidden>
            <circle className="ring-track" cx="130" cy="130" r={R} />
            <motion.circle
              className="ring-fill"
              cx="130"
              cy="130"
              r={R}
              strokeDasharray={C}
              // Opens showing the time left, then glides with the clock.
              initial={false}
              animate={{ strokeDashoffset: C * (1 - remaining) }}
              transition={{ duration: 1.2, ease }} /* progress */
            />
          </svg>
          <div className="ring-label">
            <span className="ring-min num">{Math.ceil(left)}</span>
            <span className="ring-unit">min left</span>
          </div>
        </div>
        <h2 className="focus-title">
          <Rich text={block?.title ?? 'Focus'} />
        </h2>
        <p className="focus-hint">
          {block && state.breadcrumb?.startsWith(block.title) ? (
            <Rich text={state.breadcrumb} />
          ) : (
            block?.hint ?? `Until ${hhmm(f.endsAt)}, ${duration(total)}`
          )}
        </p>
      </motion.div>

      <div className="focus-bottom">
        <form
          className="park"
          onSubmit={(e) => {
            e.preventDefault()
            if (!text.trim()) return
            onPark(text.trim())
            setText('')
            const shutdown = state.blocks.find((b) => b.kind === 'shutdown')
            setToast(`Parked. It comes back at ${shutdown ? hhmm(shutdown.start) : 'shutdown'}. Back to work.`)
          }}
        >
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="A thought pulls you away? Park it here."
            aria-label="Park a thought"
          />
        </form>
        <div className="park-toast" aria-live="polite" data-announce>
          <AnimatePresence>
            {toast && (
              <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease }}>
                {toast}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <button className="btn ghost small end" onClick={onEnd}>
          End block early
        </button>
      </div>
    </motion.div>
  )
}
