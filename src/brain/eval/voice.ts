/**
 * Hasu's voice, as a scorer for eval runs only (S13, D7). Live answers are unchanged:
 * `voice()` in wire.ts stays the only runtime copy gate.
 */

const WORDS = ['because', 'caused', 'due to', 'missed', 'again', 'only']
const MEDICAL = ['diagnose', 'diagnosis', 'symptom', 'disorder', 'attention deficit', 'autism', 'anxiety', 'depression', 'therapy', 'medication']

/** Width folded (NFKC), invisible characters removed, lower case. */
const fold = (t: string) =>
  t
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g, '')
    .toLowerCase()

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const word = (w: string, plural = false) => new RegExp(`\\b${escape(w).replace(/ /g, '\\s+')}${plural ? '(e?s)?' : ''}\\b`)

const SHORT_HOUR = /(^|[^\d:])\d:\d\d(?!\d)/
const TWELVE_HOUR = /\b\d{1,2}(:\d\d)?\s?(am|pm|a\.m\.|p\.m\.)(?![a-z])/

/** The rules a text breaks, in a fixed order; empty when it passes. */
export const voiceFails = (text: string, apps: string[]): string[] => {
  const t = fold(text)
  const out: string[] = []
  if (t.includes('!')) out.push('!')
  if (SHORT_HOUR.test(t) || TWELVE_HOUR.test(t)) out.push('time')
  for (const w of WORDS) if (word(w).test(t)) out.push(w)
  for (const w of MEDICAL) if (word(w, true).test(t)) out.push(`medical: ${w}`)
  for (const app of apps) if (word(fold(app)).test(t)) out.push(`app: ${app}`)
  return out
}
