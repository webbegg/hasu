/** The scroll area's thumb (T32, `ScrollArea.tsx`). Pure, so it is tested without a browser. */

/** The track keeps this far from the top and bottom edges (px). */
export const INSET = 4
/** The thumb is never shorter (px). */
export const MIN = 28
/** A scroll this soon after your wheel, touch, key or drag is yours (ms). */
export const YOURS_MS = 300
/** The thumb fades after you stop scrolling for this long (ms). */
export const IDLE_MS = 900

export type Measure = { top: number; height: number; view: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Where the thumb sits and how long it is, or null when everything fits. */
export const thumbOf = ({ top, height, view }: Measure): { size: number; offset: number } | null => {
  const range = height - view
  if (range < 1) return null
  const track = view - 2 * INSET
  const size = clamp((track * view) / height, Math.min(MIN, track), track)
  return { size, offset: INSET + (track - size) * clamp(top / range, 0, 1) }
}

/** How far the content moves for the thumb dragged by `dy`. */
export const scrollFor = (dy: number, m: Measure): number => {
  const t = thumbOf(m)
  if (!t) return 0
  const free = m.view - 2 * INSET - t.size
  return free > 0 ? (dy * (m.height - m.view)) / free : 0
}

/** A scroll is yours if your input came just before it; content growing is not you. */
export const byYou = (input: number | undefined, now: number): boolean => input !== undefined && now - input < YOURS_MS
