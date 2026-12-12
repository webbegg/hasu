import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SoundLab } from './SoundLab'

describe('the sound lab', () => {
  it('scrolls through Hasu\'s scroll area, as body scrolling is locked', () => {
    const html = renderToStaticMarkup(<SoundLab />)
    expect(html).toMatch(/class="scroll-area lab-page"/)
    expect(html).toContain('class="scroll-view"')
  })
})
