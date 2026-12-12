import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReplyChips } from './Stream'

describe('reply chips under the last line (T38)', () => {
  it('are buttons in one labelled group, each with its words', () => {
    const html = renderToStaticMarkup(<ReplyChips chips={["What's next", 'Sounds on']} onSay={() => {}} />)
    expect(html).toMatch(/role="group" aria-label="Replies"/)
    expect(html.match(/<button/g)).toHaveLength(2)
    expect(html).toContain('Sounds on')
  })
})
