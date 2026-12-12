import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { stagger } from '../ui/motion'

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')

/** The declarations of the rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const at = css.search(new RegExp(`(^|\\n)${selector.replace(/[.:()[\]'=]/g, '\\$&')}\\s*\\{`))
  if (at < 0) throw new Error(`no rule for ${selector}`)
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
}

// Things appear and go in 120, 180 or 260 ms, at once: no slow or late entrances (DESIGN, Motion).
// A bar or ring that glides between clock ticks is marked `/* progress */` and may take longer.
describe('motion durations', () => {
  const ui = new URL('../ui/', import.meta.url)
  const files = [...readdirSync(ui).filter((f) => f.endsWith('.tsx')).map((f) => new URL(f, ui)), new URL('../App.tsx', import.meta.url)]
  const lines = files.flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .map((line, i) => ({ at: `${f.pathname.split('/src/')[1]}:${i + 1}`, line })),
  )

  it('every duration is 120, 180 or 260 ms', () => {
    // Every number in a `duration:` expression (a condition picks one of two), and every `Nms` in a string.
    const seconds = (line: string) => [...line.matchAll(/\bduration: ([^,}]*)/g)].flatMap((m) => m[1].match(/\d*\.?\d+/g) ?? []).map(Number)
    const millis = (line: string) => [...line.matchAll(/['`\s](\d+)ms\b/g)].map((m) => Number(m[1]) / 1000)
    const off = lines.filter(
      ({ line }) => !line.includes('/* progress */') && [...seconds(line), ...millis(line)].some((s) => ![0.12, 0.18, 0.26].includes(s)),
    )
    expect(off.map((l) => `${l.at} ${l.line.trim()}`)).toEqual([])
  })

  it('nothing waits more than 120 ms to start, beyond a stagger', () => {
    const late = lines.filter(({ line }) => [...line.matchAll(/\bdelay: ([\d.]+)(?!\s*\*)/g)].some((m) => Number(m[1]) > 0.12))
    expect(late.map((l) => `${l.at} ${l.line.trim()}`)).toEqual([])
  })

  // A long list must not trickle in: only the first 3 items stagger, the rest come with the third (T37).
  it('a stagger goes through stagger(), never a bare step times the index', () => {
    const bare = lines.filter(({ line }) => /\bdelay: [\d.]+\s*\*/.test(line))
    expect(bare.map((l) => `${l.at} ${l.line.trim()}`)).toEqual([])
  })

  it('stagger() waits at most 120 ms, from the third item on', () => {
    expect([0, 1, 2, 3, 12].map((i) => stagger(i))).toEqual([0, 0.04, 0.08, 0.08, 0.08])
    expect(stagger(40, 0.06)).toBe(0.12)
    expect(stagger(40, 0.2)).toBe(0.12)
  })

  // The stylesheet follows the same rule. Loops (`infinite`) only run while Hasu works or needs you;
  // a `/* progress */` glide follows a clock; a `/* hold */` highlight comes and goes in these times, holding between.
  it('every CSS transition and animation is 120, 180 or 260 ms', () => {
    const sheets = ['./app.css', './tokens.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
    const off = [...sheets.matchAll(/\b(?:transition|animation)(?:-duration)?\s*:([^;]*);/g)]
      .map((m) => m[1])
      .filter((v) => !/infinite|\/\* (progress|hold) \*\//.test(v))
      .filter((v) => [...v.matchAll(/(\d*\.?\d+)(ms|s)\b/g)].some(([, n, u]) => ![120, 180, 260, 0].includes(Math.round(Number(n) * (u === 's' ? 1000 : 1)))))
      .map((v) => v.trim())
    expect(off).toEqual([])
  })
})

// motion animates `transform` on these buttons as they appear. A CSS transition on
// `transform` makes WebKit replay the entrance once motion commits it: a 4 px drop (L18).
describe('buttons motion brings in', () => {
  it.each(['.chip', '.btn', '.tm-tile'])('%s never transitions transform', (sel) => {
    expect(rule(sel)).toMatch(/transition:/)
    expect(rule(sel)).not.toMatch(/\btransform\b/)
  })

  it.each(['.chip:active', '.btn:active:not(:disabled)', '.tm-tile:active'])('%s presses with scale, not transform', (sel) => {
    expect(rule(sel)).toMatch(/\bscale:\s*0\.9\d/)
    expect(rule(sel)).not.toMatch(/\btransform\b/)
  })
})
