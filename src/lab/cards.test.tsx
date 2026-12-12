import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { INTENT } from '../domain/inbox'
import { canDismiss } from '../domain/selectors'
import type { Card } from '../domain/types'
import { routeOf } from '../routes'
import { CardsLab, SAMPLES, statusesOf, type Status } from './Cards'

/** S10: every card kind in each status the home or History shows, in light and dark. Dev only. */

const kinds = Object.keys(INTENT) as Card['kind'][]
const html = renderToStaticMarkup(<CardsLab />)
const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')

describe('the #cards gallery', () => {
  it('has a sample for every kind (a new kind fails typecheck: SAMPLES is a Record)', () => {
    const samples: Record<Card['kind'], unknown> = SAMPLES
    expect(Object.keys(samples).sort()).toEqual([...kinds].sort())
  })

  it('statuses follow the rules: know cards are only shown; Open and Close are never dismissed; only do cards pass (F111)', () => {
    for (const k of kinds) {
      const st = statusesOf(k)
      expect(st.length).toBeGreaterThan(0)
      expect(st).toContain('open')
      if (INTENT[k] === 'know') expect(st.filter((x) => x === 'dismissed' || x === 'later' || x === 'passed')).toEqual([])
      if (INTENT[k] !== 'do') expect(st).not.toContain('passed')
      if (!canDismiss(SAMPLES[k].open)) expect(st).not.toContain('dismissed')
    }
    expect(statusesOf('approval')).toEqual<Status[]>(['open', 'settled', 'dismissed', 'later', 'passed'])
  })

  it('renders every pair once inside each theme wrapper, counted by data-kind and data-status', () => {
    for (const theme of ['light', 'dark']) {
      const start = html.indexOf(`data-theme="${theme}"`)
      expect(start).toBeGreaterThan(-1)
      const other = html.indexOf(`data-theme="${theme === 'light' ? 'dark' : 'light'}"`)
      const part = other > start ? html.slice(start, other) : html.slice(start)
      for (const k of kinds)
        for (const st of statusesOf(k)) expect(part.split(`data-kind="${k}" data-status="${st}"`).length - 1, `${theme} ${k} ${st}`).toBe(1)
    }
    expect(html).toContain('data-gallery="cards"')
  })

  it('each data-theme scope in tokens.css matches its source block exactly (F73)', () => {
    const block = (at: number) => {
      const open = tokens.indexOf('{', at)
      let depth = 0
      for (let i = open; i < tokens.length; i++) {
        if (tokens[i] === '{') depth++
        if (tokens[i] === '}' && --depth === 0) return tokens.slice(open + 1, i)
      }
      return ''
    }
    const decls = (css: string) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => `${m[1]}: ${m[2].trim()}`).sort()
    const dark = decls(block(tokens.indexOf(':root')))
    const light = decls(block(tokens.indexOf(':root', tokens.indexOf('@media (prefers-color-scheme: light)'))))
    expect(decls(block(tokens.indexOf("[data-theme='dark']")))).toEqual(dark)
    expect(decls(block(tokens.indexOf("[data-theme='light']")))).toEqual(light)
    expect(dark).toContain('--focus-ring: rgba(143, 211, 196, 0.6)')
  })

  it('only in dev: #cards is Hasu itself in a build (F92)', () => {
    expect(routeOf('#cards', true)).toBe('cards')
    expect(routeOf('#cards', false)).toBe('app')
    expect(routeOf('#lab', false)).toBe('lab')
    expect(routeOf('', true)).toBe('app')
    const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8')
    expect(main).not.toMatch(/^import .*lab\/Cards/m)
    expect(main).toMatch(/import\.meta\.env\.DEV\s*\?\s*lazy\(/)
  })
})
