import { describe, expect, it } from 'vitest'
import { compare, parseBaseline } from './drift'
import config from './config.json'

const cfg = { minScore: 0.75, maxDrift: 0.1, timeouts: { case: 60_000, run: 900_000 } }

describe('thresholds and drift for live runs (S14)', () => {
  it('starts config.json at the planned values', () => {
    expect(config).toEqual(cfg)
  })

  it('fails under minScore', () => {
    const r = compare(0.7, { total: 0.7, at: '2026-12-05' }, cfg)
    expect(r.ok).toBe(false)
    expect(r.line).toBe('score 0.70, before 0.70, under the minimum 0.75')
  })

  it('fails when the drift is over maxDrift', () => {
    const r = compare(0.8, { total: 0.95, at: '2026-12-05' }, cfg)
    expect(r.ok).toBe(false)
    expect(r.line).toBe('score 0.80, before 0.95, drift 0.16 over 0.10')
  })

  it('passes within both', () => {
    const r = compare(0.9, { total: 0.95, at: '2026-12-05' }, cfg)
    expect(r).toEqual({ ok: true, line: 'score 0.90, before 0.95' })
  })

  it('checks minScore only without a baseline, and says so', () => {
    expect(compare(0.8, null, cfg)).toEqual({ ok: true, line: 'score 0.80, no baseline' })
    expect(compare(0.5, null, cfg)).toEqual({ ok: false, line: 'score 0.50, no baseline, under the minimum 0.75' })
  })

  it('takes a baseline total of 0 as no drift', () => {
    expect(compare(0.8, { total: 0, at: '2026-12-05' }, cfg).ok).toBe(true)
  })

  it('reads an unreadable or wrongly shaped baseline as none (R3-002)', () => {
    expect(parseBaseline('{"total": 0.9, "at": "2026-12-05"}')).toEqual({ total: 0.9, at: '2026-12-05' })
    expect(parseBaseline('{"total": 0.9')).toBeNull()
    expect(parseBaseline('{}')).toBeNull()
    expect(parseBaseline('{"total": "0.9", "at": "2026-12-05"}')).toBeNull()
    expect(parseBaseline('null')).toBeNull()
  })

  it('never fails on drift in a baseline run', () => {
    expect(compare(0.8, { total: 0.95, at: '2026-12-05' }, cfg, { baseline: true }).ok).toBe(true)
    expect(compare(0.5, { total: 0.95, at: '2026-12-05' }, cfg, { baseline: true }).ok).toBe(false)
  })
})
