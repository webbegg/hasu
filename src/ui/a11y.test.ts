import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { trapIndex } from './trap'

const ui = new URL('./', import.meta.url)
const sources = readdirSync(ui)
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => ({ f, src: readFileSync(new URL(f, ui), 'utf8') }))
const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8')

describe('dialogs (T37)', () => {
  it('every full-screen dialog says it is modal and keeps the keyboard inside', () => {
    const dialogs = sources.flatMap(({ f, src }) =>
      [...src.matchAll(/role="dialog"([\s\S]{0,400}?)>/g)].map((m) => ({ f, attrs: m[1] })),
    )
    // Focus and Too much. Go through is the home itself now, not a dialog (T42).
    expect(dialogs.length).toBeGreaterThanOrEqual(2)
    expect(dialogs.filter((d) => !/aria-modal/.test(d.attrs)).map((d) => d.f)).toEqual([])
    expect(dialogs.filter((d) => !/onKeyDown=\{trap\}/.test(d.attrs)).map((d) => d.f)).toEqual([])
  })

  it('Tab goes round inside the dialog, both ways', () => {
    expect(trapIndex(3, 2, false)).toBe(0)
    expect(trapIndex(3, 0, true)).toBe(2)
    expect(trapIndex(3, 1, false)).toBe(null)
    // Focus outside the dialog (or none) comes back to its first or last control.
    expect(trapIndex(3, -1, false)).toBe(0)
    expect(trapIndex(3, -1, true)).toBe(2)
    expect(trapIndex(0, -1, false)).toBe(null)
  })
})

describe('readable for everyone (T37)', () => {
  it("a message's time shows on keyboard focus too, not only on hover", () => {
    expect(css).toMatch(/\.msg:focus-within \.msg-time/)
  })

  it('the shimmering live line stays plain text when the system forces colours', () => {
    expect(css).toMatch(/@media \(forced-colors: active\)[^}]*\.live-text\s*\{[^}]*color:\s*CanvasText/)
  })
})
