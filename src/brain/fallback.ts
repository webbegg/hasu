import type { Step } from '../domain/types'

/**
 * Claude did not answer, so Hasu's rules did. Say why, literally, in one quiet line on the
 * first reply, so a plainer answer is never a mystery (T37). `why` is the first sentence,
 * from `whyOf` (S18).
 */
export const fromRules = (steps: Step[], why: string): Step[] => {
  const aside = `${why} This reply is from Hasu's rules.`
  const at = steps.findIndex((s) => s.type === 'say')
  if (at < 0) return [...steps, { type: 'say', text: aside }]
  return steps.map((s, i) => (i === at && s.type === 'say' ? { ...s, aside } : s))
}
