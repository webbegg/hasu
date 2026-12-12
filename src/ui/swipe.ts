/** Swipes and keys in the go-through view (T25, T26). Pure, so they are tested without a browser. */

export type Side = 'left' | 'right'

/** Past this, letting go throws the card. */
export const LINE = 120
/** A quick fling throws it too (px/s). */
export const FLING = 600

/** Where a dragged card goes when you let go, or null: back to the centre. */
export const throwOf = (offset: number, velocity: number): Side | null =>
  offset < -LINE || velocity < -FLING ? 'left' : offset > LINE || velocity > FLING ? 'right' : null

type Key = Pick<KeyboardEvent, 'key' | 'repeat' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/** The arrow keys: one press, one card. Never a held key, never with a modifier. */
export const arrowOf = (e: Key): Side | null => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null
  return e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null
}
