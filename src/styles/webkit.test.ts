import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')
const lab = readFileSync(new URL('../lab/lab.css', import.meta.url), 'utf8')

/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const at = css.search(new RegExp(`(^|\\n)\\s*${selector.replace(/[.:()[\]'=,\-\s]/g, (c) => (/\s/.test(c) ? '\\s*' : `\\${c}`))}\\s*\\{`))
  if (at < 0) throw new Error(`no rule for ${selector}`)
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
}

// The Mac app renders with the system WebKit (Safari 18), the web version with Chrome.
// Measured differences, and how app.css evens them out (L19).
describe('the Mac app looks like the web version', () => {
  it('form controls use the same text rendering as Chrome gives them', () => {
    expect(rule('button,\ninput,\ntextarea')).toMatch(/text-rendering:\s*auto/)
  })

  it('no native scrollbar shows: only the scroll area scrolls, and it hides the system bar in both engines', () => {
    const scrolling = [...css.matchAll(/([^{}]+)\{[^}]*overflow(?:-[xy])?:\s*(?:auto|scroll)/g)].map((m) => m[1].trim())
    expect(scrolling).toEqual(['.scroll-view'])
    expect(rule('.scroll-view')).toMatch(/scrollbar-width:\s*none/)
    expect(rule('.scroll-view::-webkit-scrollbar')).toMatch(/display:\s*none/)
  })

  it('the sound lab scrolls through the same scroll area, with no system bar of its own', () => {
    expect(lab).not.toMatch(/overflow(?:-[xy])?:\s*(?:auto|scroll)/)
    expect(lab).not.toMatch(/scrollbar-(?:width|color)/)
  })

  it('the composer, which scrolls past 160 px, shows no system bar either', () => {
    expect(rule('.composer textarea')).toMatch(/scrollbar-width:\s*none/)
    expect(rule('.composer textarea::-webkit-scrollbar')).toMatch(/display:\s*none/)
  })

  it('the scroll area thumb fades in and out, never pops', () => {
    expect(rule('.scroll-thumb')).toMatch(/transition:[^;]*opacity/)
    expect(rule('.scroll-thumb')).toMatch(/opacity:\s*0\b/)
    expect(rule(".scroll-thumb[data-shown]")).toMatch(/opacity:\s*1\b/)
  })
})

// Found live (L36): the panel is 440 wide, and the narrow layout hid every foot note, so the
// memory card never said what stays after Forget.
describe('the narrow panel keeps the notes that must be read', () => {
  it('the memory card says what stays, at 440 wide too', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 520px)'))
    const hides = narrow.match(/([^{}]+)\{\s*display:\s*none;?\s*\}/g) ?? []
    expect(hides.filter((r) => /\.foot-note(?![-\w])/.test(r) && !/:not\(\.memory-note\)/.test(r))).toEqual([])
  })
})
