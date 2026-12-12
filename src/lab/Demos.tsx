import { motion } from 'motion/react'
import type { ActionId } from '../sound/recipes'

/**
 * The animation each action has in Hasu. A sound is judged together with its motion,
 * so every play remounts the demo (key = pulse) and both start on the same frame.
 */

const ease = [0.2, 0.8, 0.2, 1] as const
const fast = { duration: 0.12, ease }
const base = { duration: 0.18, ease }
const slow = { duration: 0.26, ease }

const Check = ({ done, size = 14 }: { done: boolean; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden>
    <motion.path
      d="M3.5 8.5l3 3 6-7"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={{ pathLength: 0, opacity: done ? 1 : 0 }}
      animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
      transition={base}
    />
  </svg>
)

function Tick({ on }: { on: boolean }) {
  return (
    <div className="demo-tick">
      <motion.span
        className="demo-box"
        data-on={on || undefined}
        initial={on ? { scale: 0.86 } : false}
        animate={{ scale: 1 }}
        transition={fast}
      >
        <Check done={on} />
      </motion.span>
      <span className={on ? 'demo-label done' : 'demo-label'}>Shoes and jacket</span>
    </div>
  )
}

function Send({ on }: { on: boolean }) {
  return (
    <motion.span className="demo-send" data-on={on || undefined} layout transition={base}>
      {on ? (
        <motion.span className="demo-send-in" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={base}>
          <Check done size={13} /> Sent
        </motion.span>
      ) : (
        'Send'
      )}
    </motion.span>
  )
}

function Park({ on }: { on: boolean }) {
  return (
    <div className="demo-park">
      <motion.span
        className="demo-chip"
        initial={{ y: 0, scale: 1, opacity: 1 }}
        animate={on ? { y: 15, scale: 0.92, opacity: 0.55 } : { y: 0, scale: 1, opacity: 1 }}
        transition={slow}
      >
        buy batteries
      </motion.span>
      <span className="demo-tray" />
    </div>
  )
}

function Routine({ on }: { on: boolean }) {
  return (
    <div className="demo-routine" data-on={on || undefined}>
      {[0, 1, 2, 3].map((i) => (
        <motion.span
          key={i}
          className="demo-seg"
          initial={{ scaleX: i < 3 ? 1 : 0 }}
          animate={{ scaleX: i < 3 || on ? 1 : 0 }}
          transition={base}
          style={{ originX: 0 }}
        />
      ))}
      <span className="demo-routine-check">
        <Check done={on} />
      </span>
    </div>
  )
}

function Close({ on }: { on: boolean }) {
  return (
    <div className="demo-close" data-on={on || undefined}>
      <svg width={34} height={34} viewBox="0 0 34 34" aria-hidden>
        <circle cx={17} cy={17} r={14} fill="none" stroke="var(--line-strong)" strokeWidth={2} />
        <motion.circle
          cx={17}
          cy={17}
          r={14}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinecap="round"
          transform="rotate(-90 17 17)"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: on ? 1 : 0 }}
          transition={{ duration: 0.5, ease }}
        />
        <motion.circle
          cx={17}
          cy={17}
          r={4}
          fill="var(--accent)"
          initial={{ scale: 0, opacity: 0 }}
          animate={on ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
          transition={{ ...slow, delay: on ? 0.21 : 0 }}
        />
      </svg>
      <span className={on ? 'demo-label done' : 'demo-label'}>Close the day</span>
    </div>
  )
}

export function Demo({ action, pulse }: { action: ActionId; pulse: number }) {
  const on = pulse > 0
  const props = { on }
  return (
    <div className="demo" key={pulse}>
      {action === 'tick' && <Tick {...props} />}
      {action === 'send' && <Send {...props} />}
      {action === 'park' && <Park {...props} />}
      {action === 'routine' && <Routine {...props} />}
      {action === 'close' && <Close {...props} />}
    </div>
  )
}
