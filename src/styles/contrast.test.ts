import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** S6: quiet text and focus rings are readable, in dark and light, computed from the tokens. */

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
const app = readFileSync(new URL('./app.css', import.meta.url), 'utf8')

const block = (from: number) => {
  const open = tokens.indexOf('{', from)
  let depth = 0
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i] === '{') depth++
    if (tokens[i] === '}' && --depth === 0) return tokens.slice(open + 1, i)
  }
  return ''
}
const varsOf = (css: string) => Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))

const dark = varsOf(block(tokens.indexOf(':root')))
const light = { ...dark, ...varsOf(block(tokens.indexOf('@media (prefers-color-scheme: light)'))) }

type Rgba = [number, number, number, number]
const parse = (v: string): Rgba => {
  const hex = v.match(/^#([0-9a-f]{6})$/i)
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as Rgba
  const rgba = v.match(/^rgba?\(([^)]+)\)$/)
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((x) => x.trim())
    return [Number(r), Number(g), Number(b), Number(a)]
  }
  throw new Error(`not a colour: ${v}`)
}
const over = (fg: Rgba, bg: Rgba): Rgba => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1) as Rgba
const lum = ([r, g, b]: Rgba) =>
  [r, g, b].map((c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (fgVar: string, bgVar: string, t: Record<string, string>) => {
  const bg = parse(t[bgVar])
  const a = lum(over(parse(t[fgVar]), bg))
  const b = lum(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe.each([
  ['dark', dark],
  ['light', light],
])('%s', (_, t) => {
  it.each(['--bg', '--bg-deep', '--surface', '--surface-2'])('--text-3 reaches 4.5:1 on %s', (bg) => {
    expect(ratio('--text-3', bg, t)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['--bg', '--surface'])('both focus rings reach 3:1 on %s', (bg) => {
    expect(ratio('--focus-ring', bg, t)).toBeGreaterThanOrEqual(3)
    expect(ratio('--focus-ring-quiet', bg, t)).toBeGreaterThanOrEqual(3)
  })
})

describe('the focus outlines use the ring tokens (F90)', () => {
  it('the global :focus-visible outline uses --focus-ring', () => {
    expect(app).toMatch(/^:focus-visible\s*\{[^}]*outline:[^;]*var\(--focus-ring\)/m)
  })

  it('.more and .notes-line use --focus-ring-quiet', () => {
    expect(app).toMatch(/\.more:focus-visible,\s*\.notes-line:focus-visible\s*\{[^}]*outline:[^;]*var\(--focus-ring-quiet\)/)
  })

  it('a text field that drops its outline shows focus with --focus-ring (review F115)', () => {
    for (const sel of [/\.composer:focus-within/, /\.park input:focus/, /\.tm-input:focus/])
      expect(app).toMatch(new RegExp(sel.source + String.raw`\s*\{[^}]*border-color:\s*var\(--focus-ring\)`))
  })

  it('no outline uses the border tokens', () => {
    expect(app).not.toMatch(/outline:[^;]*var\(--(accent-line|line-strong)\)/)
  })
})
