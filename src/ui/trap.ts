import type { KeyboardEvent } from 'react'

/**
 * Where Tab goes inside a dialog with `count` controls, focus at `at` (-1: outside or none).
 * Null when the browser's own order is right.
 */
export const trapIndex = (count: number, at: number, back: boolean): number | null => {
  if (!count) return null
  if (at < 0) return back ? count - 1 : 0
  if (!back && at === count - 1) return 0
  if (back && at === 0) return count - 1
  return null
}

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** onKeyDown for a modal dialog: Tab and Shift-Tab go round inside it (T37). */
export const trap = (e: KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Tab') return
  const list = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const next = trapIndex(list.length, list.indexOf(document.activeElement as HTMLElement), e.shiftKey)
  if (next === null) return
  e.preventDefault()
  list[next].focus()
}
