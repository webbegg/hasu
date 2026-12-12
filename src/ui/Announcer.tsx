import { useEffect, useRef, useState } from 'react'
import type { State } from '../domain/types'
import { announceOf } from './announce'

/**
 * The one screen-reader voice (S5): a finished Hasu line, a new top card, a block change. Hidden
 * on screen. A new text replaces the old; the same text again re-keys the node so it is read again;
 * a step with nothing to say leaves the region as it is.
 */
export function Announcer({ state }: { state: State }) {
  const prev = useRef<State | undefined>(undefined)
  const [said, setSaid] = useState({ text: '', n: 0 })
  useEffect(() => {
    const text = announceOf(prev.current, state)
    prev.current = state
    if (text) setSaid((s) => ({ text, n: s.n + 1 }))
  }, [state])
  return (
    <div className="announcer" aria-live="polite" data-announce>
      <span key={said.n}>{said.text}</span>
    </div>
  )
}
