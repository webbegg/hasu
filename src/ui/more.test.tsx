import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { cutReply, REPLY_MAX } from './more'
import { LongText } from './Stream'

const long = 'The RFC can start with the semantic layer. ' + [1, 2, 3, 4].map((n) => `Then component family ${n} follows, with a review that week. `).join('')

describe('short replies with More (T38)', () => {
  it('a short reply stays whole', () => {
    expect(cutReply('Day open.')).toEqual({ head: 'Day open.', rest: '' })
  })

  it('a long one is cut at the last full sentence before the limit', () => {
    const { head, rest } = cutReply(long)
    expect(head.length).toBeLessThanOrEqual(REPLY_MAX)
    expect(head).toMatch(/\.$/)
    expect(`${head} ${rest}`).toBe(long.trim())
  })

  it('with no sentence end before the limit, it is cut at a space, never inside a word', () => {
    const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
    const { head, rest } = cutReply(words)
    expect(head.length).toBeLessThanOrEqual(REPLY_MAX)
    expect(`${head} ${rest}`).toBe(words)
  })

  it('a short abbreviation is not a sentence end; a word with no space is cut at the limit (review R3-005)', () => {
    const text = `Use a tool, e.g. the token linter, for ${'each file and each theme, '.repeat(10)}done`
    expect(cutReply(text).head).not.toMatch(/e\.g\.$/)
    const url = `https://example.com/${'a'.repeat(400)}`
    expect(cutReply(url).head).toHaveLength(REPLY_MAX)
    expect(cutReply(url).head + cutReply(url).rest).toBe(url)
  })

  it('at the limit it stays whole; one past it, it is cut', () => {
    const at = `${'word '.repeat(48)}`.trim()
    expect(cutReply(at.padEnd(REPLY_MAX, 'x')).rest).toBe('')
    expect(cutReply(`${at.padEnd(REPLY_MAX, 'x')} y`).rest).toBe('y')
  })

  it('shows the first part and a More button, closed', () => {
    const html = renderToStaticMarkup(<LongText text={long} done />)
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>More<\/button>/)
    expect(html).not.toContain(cutReply(long).rest.slice(0, 30))
  })

  it('no More while the reply is still being typed', () => {
    expect(renderToStaticMarkup(<LongText text={long} done={false} />)).not.toContain('More')
  })
})
