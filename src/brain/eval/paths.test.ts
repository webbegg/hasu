import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evalOut } from './paths'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

describe('eval output stays out of the repo root (S4)', () => {
  it('goes under eval-runs/ in the repo root by default, and the folder exists', () => {
    expect(evalOut('answer-eval.json')).toBe(join(root, 'eval-runs', 'answer-eval.json'))
    expect(existsSync(join(root, 'eval-runs'))).toBe(true)
  })

  it('lets an override win', () => {
    expect(evalOut('answer-eval.json', '/tmp/mine.json')).toBe('/tmp/mine.json')
  })

  it('treats an empty override as none', () => {
    expect(evalOut('signals-eval.json', '')).toBe(join(root, 'eval-runs', 'signals-eval.json'))
  })
})
