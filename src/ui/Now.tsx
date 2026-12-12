import { AnimatePresence, motion } from 'motion/react'
import { currentBlock, findCard, nextBlock, progress } from '../domain/selectors'
import { duration, hhmm } from '../domain/time'
import type { CardAction, State } from '../domain/types'
import { Checklist } from './Cards'
import { Grow } from './Grow'
import { Rich } from './Rich'

const ease = [0.2, 0.8, 0.2, 1] as const
const fold = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: 'auto' }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18, ease } }

/** The answer to "what do I do right now?" Always visible, never more than this. */
export function Now({
  state,
  onFocus,
  act,
  flash,
}: {
  state: State
  onFocus: () => void
  act: (cardId: string, a: CardAction) => void
  flash: string | null
}) {
  const b = currentBlock(state)
  const next = nextBlock(state)
  if (!b) return null
  const left = b.end - state.now
  const routine = b.kind === 'routine' ? findCard(state, b.id) : undefined
  const routineLine =
    routine?.kind === 'checklist' && routine.status === 'open'
      ? `${routine.items.filter((i) => i.done).length} of ${routine.items.length} done`
      : undefined
  const soon = next && (next.kind === 'transition' || next.kind === 'meeting') && next.start - state.now <= 20
  const focusing = state.focus?.blockId === b.id

  return (
    <section
      className="now"
      id={routineLine ? `card-${b.id}` : undefined}
      data-kind={b.kind}
      data-flash={flash && flash === b.id ? '' : undefined}
    >
      {/* A new block, a done routine, a wrapped line: the card changes height smoothly. */}
      <Grow>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={b.id + b.title}
          className="now-inner"
          style={{ display: 'flow-root' }}
          initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -6, filter: 'blur(4px)', transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
          transition={{ duration: 0.26, ease }}
        >
          <div className="now-row">
            <div className="now-text">
              <h1 className="now-title">
                <Rich text={b.title} />
              </h1>
              <p className="now-hint">
                {routineLine ?? b.hint ?? (b.kind === 'quiet' ? `Until ${hhmm(b.end)}. Sleep.` : `Until ${hhmm(b.end)}`)}
              </p>
            </div>
            {b.kind === 'focus' && (
              <button className="btn primary now-cta" onClick={onFocus}>
                {focusing ? 'Back to focus' : 'Start focus'}
                <kbd>F</kbd>
              </button>
            )}
          </div>
          {routine?.kind === 'checklist' && routine.status === 'open' && (
            <Checklist card={routine} act={(a) => act(routine.id, a)} now={state.now} bare />
          )}
          {b.kind !== 'quiet' && (
            <div className="now-time">
              <div className="bar" aria-hidden>
                <motion.span initial={false} animate={{ scaleX: progress(state) }} transition={{ duration: 0.6, ease }} /* progress */ />
              </div>
              <span className="num">
                {duration(left)} left · until {hhmm(b.end)}
              </span>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {next && (
          <motion.div key="next" {...fold} style={{ overflow: 'hidden' }}>
            <p className="now-next" data-soon={soon || undefined}>
              <span>Next</span> {next.title} · <span className="num">{hhmm(next.start)}</span>
              {soon && <span className="num"> · in {duration(next.start - state.now)}</span>}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      </Grow>
    </section>
  )
}
