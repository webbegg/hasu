import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { current, FEELINGS, feelingLabel, measureOf, offers, patternLine, seenLine, whyOf, type Measure } from '../domain/relief'
import type { State } from '../domain/types'
import type { Hasu } from '../runtime/useHasu'
import { smallestStep } from '../mock/assistant'
import { stagger } from './motion'
import { trap } from './trap'
import { Rich } from './Rich'

const ease = [0.2, 0.8, 0.2, 1] as const
const step = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6, transition: { duration: 0.12 } },
  transition: { duration: 0.26, ease },
}

type Api = Hasu['relief']

/**
 * Too much. Everything else disappears. Name what is happening in one tap,
 * then one thing to do. Research: docs/research/too-much-flow.md.
 */
export function TooMuch({ state, relief }: { state: State; relief: Api }) {
  const screen = state.relief!
  return (
    <motion.div
      className="toomuch"
      role="dialog"
      aria-modal
      aria-label="Too much"
      onKeyDown={trap}
      data-step={screen.step}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
      transition={{ duration: 0.26, ease }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={screen.step + (screen.more ? '-more' : '')} className="tm-panel" {...step}>
          {screen.step === 'name' && <Name relief={relief} />}
          {screen.step === 'offer' && <Offer state={state} relief={relief} />}
          {screen.step === 'doing' && <Doing state={state} relief={relief} />}
          {screen.step === 'quiet' && <Quiet relief={relief} />}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

function Name({ relief }: { relief: Api }) {
  // 1–6 pick a tile, 0 is "Not sure". The same keys every time.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const n = Number(e.key)
      if (n >= 1 && n <= FEELINGS.length) relief.feel(FEELINGS[n - 1].id)
      else if (e.key === '0') relief.feel('unsure')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [relief])

  return (
    <>
      <p className="tm-kicker">Too much · 2 taps</p>
      <h2 className="tm-title">What is happening?</h2>
      <div className="tm-grid">
        {FEELINGS.map((f, i) => (
          <motion.button
            key={f.id}
            className="tm-tile"
            data-feeling={f.id}
            onClick={() => relief.feel(f.id)}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: stagger(i, 0.03), duration: 0.18, ease }}
          >
            <span className="tm-tile-label">{f.label}</span>
            <span className="tm-tile-hint">{f.hint}</span>
            <kbd className="tm-key">{i + 1}</kbd>
          </motion.button>
        ))}
      </div>
      <div className="tm-foot">
        <button className="btn ghost small" onClick={() => relief.feel('unsure')}>
          Not sure <kbd>0</kbd>
        </button>
        <span className="tm-spacer" />
        <button className="btn ghost small" onClick={relief.close}>
          Back <kbd>Esc</kbd>
        </button>
      </div>
    </>
  )
}

const lineFor = (m: Measure, s: State) => (m.id === 'start2' ? `Only this: ${smallestStep(s)}` : m.line)

function Offer({ state, relief }: { state: State; relief: Api }) {
  const r = current(state)!
  const list = r.offered.map(measureOf).filter((m): m is Measure => !!m)
  // A retry recomputes nothing: it shows what was offered when you named it.
  const [first, ...rest] = list.length ? list : offers(state, r.feeling).map((id) => measureOf(id)!)
  return (
    <>
      <p className="tm-kicker">{feelingLabel(r.feeling)}</p>
      <Discover state={state} feeling={r.feeling} seen={r.seen} id={r.id} />
      {first ? (
        <>
          <h2 className="tm-title">{first.label}</h2>
          <p className="tm-meta num">
            {first.minutes} min · {whyOf(state, r.feeling, first.id)}
          </p>
          <p className="tm-line">
            <Rich text={lineFor(first, state)} />
          </p>
          <div className="tm-actions">
            <button className="btn primary" onClick={() => relief.choose(first.id)} autoFocus>
              Start
            </button>
            {rest.length > 0 && !state.relief?.more && (
              <button className="btn ghost" onClick={relief.more}>
                Something else
              </button>
            )}
            <button className="btn ghost" onClick={relief.log}>
              Nothing, just log it
            </button>
          </div>
          {state.relief?.more && (
            <div className="tm-alts">
              {rest.map((m) => (
                <button key={m.id} className="choice" onClick={() => relief.choose(m.id)}>
                  <span className="tm-alt-label">{m.label}</span>
                  <span className="tm-alt-meta num">
                    {m.minutes} min · {whyOf(state, r.feeling, m.id)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <h2 className="tm-title">Nothing else to try for this today.</h2>
          <p className="tm-line">That is OK. Hasu keeps this moment, so tomorrow it knows more.</p>
          <div className="tm-actions">
            <button className="btn primary" onClick={relief.log} autoFocus>
              Log it and close
            </button>
          </div>
        </>
      )}
    </>
  )
}

const R = 54
const C = 2 * Math.PI * R

/** Time left as a draining ring and whole minutes: no seconds tick (DESIGN, T37). */
export function Countdown({ left, total }: { left: number; total: number }) {
  const remaining = total ? left / total : 0
  return (
    <div className="ring tm-ring">
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle className="ring-track" cx="60" cy="60" r={R} />
        <motion.circle
          className="ring-fill"
          cx="60"
          cy="60"
          r={R}
          strokeDasharray={C}
          initial={false}
          animate={{ strokeDashoffset: C * (1 - remaining) }}
          transition={{ duration: 1, ease: 'linear' }} /* progress */
        />
      </svg>
      <div className="ring-label">
        <span className="ring-min num">{Math.ceil(Math.max(0, left) / 60)}</span>
        <span className="ring-unit">min left</span>
      </div>
    </div>
  )
}

function Doing({ state, relief }: { state: State; relief: Api }) {
  const r = current(state)!
  const m = measureOf(r.chosen ?? '')!
  if (m.mode === 'worry') return <Worry relief={relief} />
  if (m.items) return <Checklist m={m} relief={relief} />
  return <Timer m={m} state={state} relief={relief} />
}

/** A guided one: a countdown, then Hasu asks. Real seconds, whatever the test clock does. */
function Timer({ m, state, relief }: { m: Measure; state: State; relief: Api }) {
  const [left, setLeft] = useState(m.seconds ?? 60)
  const done = useRef(false)
  useEffect(() => {
    const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (left > 0 || done.current) return
    done.current = true
    relief.done()
  }, [left, relief])
  return (
    <>
      <p className="tm-kicker">{m.label}</p>
      {m.id === 'exhale' && (
        <div className="breath" aria-hidden>
          <span />
        </div>
      )}
      <p className="tm-step">
        <Rich text={lineFor(m, state)} />
      </p>
      <Countdown left={left} total={m.seconds ?? 60} />
      <div className="tm-actions">
        <button className="btn ghost" onClick={relief.done}>
          {left > (m.seconds ?? 60) / 2 ? 'Stop' : 'Done'}
        </button>
      </div>
    </>
  )
}

function Checklist({ m, relief }: { m: Measure; relief: Api }) {
  const [on, setOn] = useState<string[]>([])
  const all = on.length === m.items!.length
  return (
    <>
      <p className="tm-kicker">{m.label}</p>
      <p className="tm-line">{m.line}</p>
      <div className="tm-checks">
        {m.items!.map((it) => (
          <button key={it} className="chip" aria-pressed={on.includes(it)} onClick={() => setOn((x) => (x.includes(it) ? x.filter((y) => y !== it) : [...x, it]))}>
            {it}
          </button>
        ))}
      </div>
      <div className="tm-actions">
        <button className={`btn ${all ? 'primary' : 'ghost'}`} onClick={relief.done}>
          Done
        </button>
      </div>
    </>
  )
}

function Worry({ relief }: { relief: Api }) {
  const [text, setText] = useState('')
  const save = () => text.trim() && relief.worry(text.trim())
  return (
    <>
      <p className="tm-kicker">Worry slot</p>
      <h2 className="tm-title">Write the thought in one line.</h2>
      <p className="tm-line">Hasu keeps it and books a time for it. Until then, it can wait.</p>
      <input
        className="tm-input"
        autoFocus
        value={text}
        placeholder="I keep thinking that…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <div className="tm-actions">
        <button className="btn primary" disabled={!text.trim()} onClick={save}>
          Save it for later
        </button>
      </div>
    </>
  )
}

/** Empty, shut down: no questions, no choices. */
function Quiet({ relief }: { relief: Api }) {
  return (
    <>
      <p className="tm-step tm-quiet">Nothing to do. Hasu is quiet until you write.</p>
      <div className="tm-actions">
        <button className="btn ghost small" onClick={relief.close}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
    </>
  )
}

/**
 * Why this might be happening, without asking: what Hasu saw today, and the pattern from memory.
 * Both quiet, both skippable by just not reading them.
 */
function Discover({ state, feeling, seen, id }: { state: State; feeling: Parameters<typeof patternLine>[1]; seen?: string[]; id: string }) {
  const saw = seenLine(state, seen)
  const pattern = patternLine(state, feeling, id)
  if (!saw && !pattern) return null
  return (
    <div className="tm-why">
      {saw && <p className="tm-hint">{saw}</p>}
      {pattern && <p className="tm-hint">{pattern}</p>}
    </div>
  )
}
