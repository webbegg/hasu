import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Countdown } from './TooMuch'

describe('the Too much countdown (T37)', () => {
  it('shows whole minutes and a ring, never ticking seconds', () => {
    const html = renderToStaticMarkup(<Countdown left={75} total={120} />)
    expect(html).not.toMatch(/\d:\d\d/)
    expect(html).toMatch(/>2<.*min left/)
    expect(html).toContain('<svg')
  })

  it('says 1 min left for the last minute, 2 from 61 s, and 0 only at the end (review R3-004)', () => {
    expect(renderToStaticMarkup(<Countdown left={1} total={60} />)).toMatch(/>1<.*min left/)
    expect(renderToStaticMarkup(<Countdown left={61} total={120} />)).toMatch(/>2<.*min left/)
    expect(renderToStaticMarkup(<Countdown left={0} total={60} />)).toMatch(/>0<.*min left/)
    expect(renderToStaticMarkup(<Countdown left={0} total={0} />)).toMatch(/>0<.*min left/)
  })
})
