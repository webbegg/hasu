import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { initialState } from '../domain/machine'
import { at } from '../domain/time'
import type { State } from '../domain/types'
import { Home } from './Home'
import { Stream } from './Stream'

/** The long wait line and Stop on both live lines (S19). Static markup: no DOM environment (D6). */

const none = () => {}
const stack = { dismiss: none, undismiss: none, later: none, clear: none }
const working: State = { ...initialState(at('10:42')), agent: { status: 'working', activity: 'Reading' } }
const wait = { line: 'waiting for Claude since 10:42', onStop: none }
const home = (w?: typeof wait) => renderToStaticMarkup(<Home state={working} act={none} stack={stack} onSay={none} onHistory={none} onReply={none} keys={false} wait={w} />)
const history = (w?: typeof wait) => renderToStaticMarkup(<Stream state={working} act={none} flash={null} onBack={none} wait={w} />)

describe('the wait line (S19)', () => {
  it('shows no wait text and no Stop while working without a wait, as for the mock brain', () => {
    for (const html of [home(), history()]) {
      expect(html).toContain('Reading')
      expect(html).not.toContain('waiting for Claude')
      expect(html).not.toContain('>Stop<')
    }
  })

  it('shows no Stop for an empty wait line, before 10 s', () => {
    for (const html of [home({ line: '', onStop: none }), history({ line: '', onStop: none })]) expect(html).not.toContain('>Stop<')
  })

  it('shows the activity, the wait text and Stop on both live lines', () => {
    for (const html of [home(wait), history(wait)]) {
      expect(html).toContain('Reading · waiting for Claude since 10:42')
      expect(html).toMatch(/<button[^>]*>Stop<\/button>/)
    }
  })
})

describe('the wait is wired (S19, F120)', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  const hasu = read('../runtime/useHasu.ts')

  it('sets waiting only next to the ask call', () => {
    const sets = [...hasu.matchAll(/setWaiting\(\{/g)]
    expect(sets).toHaveLength(1)
    const near = hasu.slice(sets[0].index, sets[0].index! + 300)
    expect(near).toContain('await ask(')
  })

  it("answer's catch settles a Stop before any rules fallback", () => {
    const stopped = hasu.indexOf('stoppedSteps(')
    expect(stopped).toBeGreaterThan(-1)
    expect(stopped).toBeLessThan(hasu.indexOf('fromRules('))
  })

  it('App builds the wait with waitLine, and the fired 10 s timer shows it (R4-001)', () => {
    const app = read('../App.tsx')
    expect(app).toContain('waitLine(')
    expect(app).toMatch(/waitLine\(waiting\.ms, Date\.now\(\), waiting\.at, due === waiting\.ms\)/)
  })
})
