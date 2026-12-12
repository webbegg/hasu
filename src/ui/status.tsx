import { AnimatePresence, motion } from 'motion/react'
import type { State } from '../domain/types'

const ease = [0.2, 0.8, 0.2, 1] as const

/**
 * The words next to the lotus: what Hasu is doing while it works ("Reading your notes"),
 * else the block's mode. Literal, never a typing dot or a face (Muse and Dots research, T37).
 */
export const headerLine = (agent: State['agent'], mode: string): string =>
  agent.status === 'working' && agent.activity ? agent.activity : mode

/** The header's line. A change crossfades in place, so the header never jumps. */
export function Status({ agent, mode }: { agent: State['agent']; mode: string }) {
  const line = headerLine(agent, mode)
  const working = line !== mode
  return (
    // Not live: the Announcer speaks block changes, and the activity here changes often (S5).
    <span className="mode">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={line}
          className="mode-text"
          data-working={working || undefined}
          initial={{ opacity: 0, y: 2 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -2, transition: { duration: 0.12 } }}
          transition={{ duration: 0.18, ease }}
        >
          {line}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
