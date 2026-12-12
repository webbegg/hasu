/** The most of a reply shown before More (T38): about two short sentences. */
export const REPLY_MAX = 240

/** A sentence ends at . or ? followed by a space and a capital, a digit or a quote: "e.g. the" is not an end. */
const END = /[.?](?=\s+["'(A-Z0-9])/g

/**
 * A long reply is cut at the last full sentence that fits, else at the last space, else at the
 * limit: the first part shows, the rest waits behind More. A short reply stays whole.
 */
export const cutReply = (text: string, max = REPLY_MAX): { head: string; rest: string } => {
  const t = text.trim()
  if (t.length <= max) return { head: t, rest: '' }
  const window = t.slice(0, max + 1)
  let sentence = -1
  for (const m of window.matchAll(END)) if (m.index < max) sentence = m.index
  const space = window.lastIndexOf(' ')
  const at = sentence > max / 3 ? sentence + 1 : space > 0 ? space : max
  return { head: t.slice(0, at).trim(), rest: t.slice(at).trim() }
}
