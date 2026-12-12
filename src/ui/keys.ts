import type { Card } from '../domain/types'

type Key = { key: string; repeat?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean }

/**
 * Keys inside a choice card (S7): the arrows move and wrap, Home and End go to the ends, a, b, c
 * pick (only while focus is inside the card). A modifier or a held key does nothing.
 */
export const choiceKey = (e: Key, index: number, count: number, inside: boolean): { move: number } | { pick: number } | null => {
  if (count === 0 || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') return { move: (index + 1) % count }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') return { move: (index - 1 + count) % count }
  if (e.key === 'Home') return { move: 0 }
  if (e.key === 'End') return { move: count - 1 }
  if (inside && /^[a-z]$/i.test(e.key)) {
    const i = e.key.toLowerCase().charCodeAt(0) - 97
    return i < count ? { pick: i } : null
  }
  return null
}

/** Focus is inside a card that owns its keys (`data-card-keys`): the home's and App's keys stand back. */
export const inCardKeys = (target: unknown): boolean => {
  const t = target as { closest?: (s: string) => unknown } | null
  return typeof t?.closest === 'function' && !!t.closest('[data-card-keys]')
}

/**
 * Where focus goes after the top card leaves by your action (F95): the deck when another card
 * waits, so the arrow keys act on it at once; else the composer.
 */
export const focusAfterSettle = (nextTop: Card | undefined): 'deck' | 'composer' => (nextTop ? 'deck' : 'composer')

/** A card leaves at once after your action; later than this, it left by time, not by you. */
export const HANDOFF_MS = 1000

/**
 * Whether focus moves now (review R3-002): only when the card you acted on (`was`, with the
 * `performance.now()` of your action) has left the top, and within `HANDOFF_MS`. A card that
 * stays on top (a next step), or leaves by time while you are elsewhere, moves nothing.
 */
export const focusAfterLeave = (was: { id: string; at: number } | null, top: Card | undefined, now: number): 'deck' | 'composer' | null =>
  !was || was.id === top?.id || now - was.at > HANDOFF_MS ? null : focusAfterSettle(top)
