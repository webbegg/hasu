import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** S9: the working line's shimmer is a band moved by transform, not a repainted gradient. */

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')
const rule = (sel: RegExp) => css.match(new RegExp(sel.source + String.raw`\s*\{([^}]*)\}`))?.[1] ?? ''
const keyframes = css.match(/@keyframes sweep\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

describe('the live line shimmer', () => {
  it('sweeps with transform, never background-position', () => {
    expect(keyframes).toMatch(/transform:\s*translateX/)
    expect(keyframes).not.toMatch(/background-position/)
  })

  it('a band over plain text, clipped to the line, moving in steps', () => {
    const text = rule(/\n\.live-text/)
    expect(text).toMatch(/display:\s*inline-block/)
    expect(text).toMatch(/overflow:\s*hidden/)
    expect(text).not.toMatch(/background-clip/)
    expect(rule(/\.live-text::after/)).toMatch(/animation:[^;]*sweep[^;]*steps\(/)
  })

  it('forced colours hide the band and keep the text plain', () => {
    const forced = css.match(/@media \(forced-colors: active\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(forced).toMatch(/\.live-text::after\s*\{[^}]*display:\s*none/)
  })
})
