import { describe, expect, it } from 'vitest'
import { eraseThenFresh, keptAfterErase } from './data'
import { realDay, serialize } from '../domain/live'

describe('erase in the panel (T36)', () => {
  it('starts with nothing: no made-up history or ideas, only a fresh day with your choices', () => {
    const d = new Date(2026, 11, 1, 10, 0)
    const kept = Object.fromEntries(keptAfterErase(serialize(realDay(d), d), d))
    expect(kept['hasu.journal']).toBe('[]')
    expect(JSON.parse(kept['hasu.ideas'])).toEqual({ topics: [], ideas: [] })
    expect(JSON.parse(kept['hasu.day']).key).toBe('2026-12-01')
    expect(Object.keys(Object.fromEntries(keptAfterErase(null, d)))).toEqual(['hasu.journal', 'hasu.ideas'])
  })

  it('erases, tells the Settings window, then starts fresh', async () => {
    const log: string[] = []
    await eraseThenFresh(
      async () => void log.push('erase'),
      (ok) => void log.push(`told ${ok}`),
      () => log.push('reload'),
    )
    expect(log).toEqual(['erase', 'told true', 'reload'])
  })

  it('waits for the window to hear it before starting fresh, but not for long', async () => {
    const log: string[] = []
    await eraseThenFresh(
      async () => {},
      () => new Promise<void>((done) => setTimeout(() => (log.push('heard'), done()), 10)),
      () => log.push('reload'),
    )
    expect(log).toEqual(['heard', 'reload'])
    const slow: string[] = []
    const t0 = Date.now()
    await eraseThenFresh(async () => {}, () => new Promise<void>(() => {}), () => slow.push('reload'), 30)
    expect(slow).toEqual(['reload'])
    expect(Date.now() - t0).toBeLessThan(500)
  })

  it('if the store could not erase everything, it says so, and still starts fresh: the page saves nothing more', async () => {
    const log: string[] = []
    await eraseThenFresh(
      async () => {
        throw new Error('busy')
      },
      (ok) => void log.push(`told ${ok}`),
      () => log.push('reload'),
    )
    expect(log).toEqual(['told false', 'reload'])
  })
})
