import { Component, type ReactNode } from 'react'

const KEY = 'hasu.recovered'
/** Two errors closer than this: reloading again would loop. */
const LOOP_MS = 10_000

/** After a render error: reload at once (the day is saved as it changes), unless it just did. */
export const recoverBy = (last: number | undefined, now: number): 'reload' | 'ask' => (last !== undefined && now - last < LOOP_MS ? 'ask' : 'reload')

/** Storage that cannot be read or written never stops the recovery. */
const stamp = {
  get: (): number | undefined => {
    try {
      const raw = sessionStorage.getItem(KEY)
      return raw ? Number(raw) : undefined
    } catch {
      return undefined
    }
  },
  set: (t: number) => {
    try {
      sessionStorage.setItem(KEY, String(t))
    } catch {
      // Without the stamp a loop is possible, so ask instead of reloading.
      return false
    }
    return true
  },
}

/**
 * A render error never leaves a blank panel: the page reloads into the saved day. If it fails
 * again right away, `fallback` (one quiet line and Reload, by default) instead of a loop.
 */
export class Recover extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('Hasu recovered from a render error', error)
    const now = Date.now()
    if (recoverBy(stamp.get(), now) === 'reload' && stamp.set(now)) location.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    return (
      <div className="recover">
        <p>Hasu could not draw this screen. Your day is saved.</p>
        <button className="btn primary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
