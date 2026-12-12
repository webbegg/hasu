import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fakeMode, fakeReply } from './fake'
import { FAKE_MODES } from '../src/brain/fake-modes'

const NOW = Date.UTC(2026, 11, 5, 10, 0)
const on = { HASU_BRAIN_FAKE: '1' }

describe('fake brain modes (S17)', () => {
  it('has the six modes', () => {
    expect(FAKE_MODES).toEqual(['ok', 'slow', 'hang', 'malformed', 'limit', 'signedout'])
  })

  it('answers ok at once', () => {
    expect(fakeReply('ok', NOW)).toEqual({ status: 200, body: { wire: { say: 'Fake brain answer.', ops: [] }, ms: 0 }, delayMs: 0 })
  })

  it('answers slow as ok after 12 s', () => {
    expect(fakeReply('slow', NOW)).toEqual({ ...fakeReply('ok', NOW), delayMs: 12_000 })
  })

  it('never answers on hang', () => {
    expect(fakeReply('hang', NOW).delayMs).toBeNull()
  })

  it('sends a wire toSteps rejects on malformed', () => {
    expect(fakeReply('malformed', NOW)).toEqual({ status: 200, body: { wire: 'not the wire', ms: 0 }, delayMs: 0 })
  })

  it('sends the 502 limit body, resetting 60 minutes from now in epoch ms', () => {
    expect(fakeReply('limit', NOW)).toEqual({ status: 502, body: { error: 'Fake brain: usage limit.', kind: 'limit', resetsAt: NOW + 3_600_000 }, delayMs: 0 })
  })

  it('sends the 502 signed-out body', () => {
    expect(fakeReply('signedout', NOW)).toEqual({ status: 502, body: { error: 'Fake brain: signed out.', kind: 'signedout' }, delayMs: 0 })
  })

  it('reads the mode from the header only with HASU_BRAIN_FAKE=1', () => {
    expect(fakeMode('limit', on)).toBe('limit')
    expect(fakeMode(['slow'], on)).toBe('slow')
    expect(fakeMode('limit', {})).toBeNull()
    expect(fakeMode('limit', { HASU_BRAIN_FAKE: '0' })).toBeNull()
    expect(fakeMode('explode', on)).toBeNull()
    expect(fakeMode(undefined, on)).toBeNull()
  })
})

describe('fake brain wiring (S17, F119)', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

  it('the plugin picks the fake before it loads the SDK brain', () => {
    const src = read('./plugin.ts')
    expect(src).toContain('fakeMode(')
    expect(src.indexOf('fakeMode(')).toBeLessThan(src.indexOf("import('./brain.ts')"))
  })

  it('the TEST bar sets the mode and the client sends it', () => {
    expect(read('../src/ui/DevBar.tsx')).toContain('setFake(')
    expect(read('../src/brain/client.ts')).toContain("'x-hasu-fake'")
  })
})
