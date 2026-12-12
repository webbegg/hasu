import type { Minute } from './types'

/** "07:15" → 435 */
export const at = (hhmm: string): Minute => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** 435 → "07:15" */
export const hhmm = (min: Minute): string => {
  const m = ((Math.floor(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Exact, never vague: "1 h 20 min", "18 min", "1 min". */
export const duration = (min: Minute): string => {
  // Ceil: with 63.4 min left the clock already reads one minute less, so "64 min" matches it.
  const m = Math.max(0, Math.ceil(min - 1e-6))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}
