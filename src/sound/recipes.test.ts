import { describe, expect, it } from 'vitest'
import { ACTIONS, FAMILIES, RECIPES, end, type Voice } from './recipes'

const all = FAMILIES.flatMap((f) => ACTIONS.map((a) => ({ f: f.id, a, voices: RECIPES[f.id][a.id] })))

describe('sound recipes follow the rules', () => {
  it('every family has a sound for every action', () => {
    for (const { voices } of all) expect(voices.length).toBeGreaterThan(0)
  })

  it('every sound ends within its action budget (short, no tails)', () => {
    for (const { f, a, voices } of all) {
      expect(Math.max(...voices.map(end)), `${f}/${a.id}`).toBeLessThanOrEqual(a.budget)
    }
  })

  it('pitches stay warm: tones at or under 4 kHz, noise centred at or under 5 kHz', () => {
    for (const { f, a, voices } of all) {
      for (const v of voices) {
        const top = Math.max(v.freq, v.glideTo ?? 0)
        expect(top, `${f}/${a.id}`).toBeLessThanOrEqual(v.kind === 'tone' ? 4000 : 5000)
      }
    }
  })

  it('never louder than full scale at any moment', () => {
    for (const { f, a, voices } of all) {
      for (const v of voices) {
        const sum = voices.filter((o) => o.at <= v.at && end(o) > v.at).reduce((n, o) => n + o.gain, 0)
        expect(sum, `${f}/${a.id}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('completions rise: more than one note, and the last note is higher than the first', () => {
    const notes = (vs: Voice[]) => vs.filter((v) => v.kind === 'tone' && !v.partial).sort((x, y) => x.at - y.at)
    for (const { f, a, voices } of all.filter((x) => x.a.completion)) {
      const n = notes(voices)
      expect(new Set(n.map((v) => v.at)).size, `${f}/${a.id}`).toBeGreaterThan(1)
      expect(n.at(-1)!.freq, `${f}/${a.id}`).toBeGreaterThan(n[0].freq)
    }
  })
})
