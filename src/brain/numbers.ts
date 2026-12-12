/**
 * Facts the model writes come from what it was given (S15, D8): times and digit numbers,
 * not derived amounts or number words. A time is H:MM or HH:MM, read as HH:MM; a number is a
 * run of digits that is not part of a time. Each is matched as a whole token against the same
 * kind of token in the sources, so a "3" is not satisfied by "13:00".
 */

export type TokenKind = 'time' | 'number'

const TIME = /(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g

const tokens = (text: string): Record<TokenKind, string[]> => {
  const times = [...text.matchAll(TIME)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`)
  const numbers = [...(text.replace(TIME, ' ').match(/\d+/g) ?? [])]
  return { time: times, number: numbers }
}

/** The tokens of `kinds` in `text` that appear in no source, in order, without repeats. */
export const unsourced = (text: string, sources: string[], kinds: TokenKind[]): string[] => {
  const known = sources.map(tokens)
  const mine = tokens(text)
  const out: string[] = []
  for (const k of kinds)
    for (const t of mine[k]) if (!out.includes(t) && !known.some((x) => x[k].includes(t))) out.push(t)
  return out
}
