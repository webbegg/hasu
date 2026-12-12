import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** The error kinds are wired end to end (S18, F119): the pure parts are tested elsewhere. */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('brain error wiring (S18)', () => {
  it('the server brain names its failures with kindOf and the shared timeout', () => {
    const src = read('../../server/brain.ts')
    expect(src).toContain('kindOf(')
    expect(src).toContain('BRAIN_TIMEOUT_MS')
    expect(src).not.toMatch(/TIMEOUT_MS = /)
  })

  it('the plugin sends errorBody as the 502', () => {
    expect(read('../../server/plugin.ts')).toMatch(/send\(502, out\)/)
    expect(read('../../server/plugin.ts')).toContain('errorBody(')
  })

  it('the fake brain builds its 502 bodies with errorBody', () => {
    const src = read('../../server/fake.ts')
    expect(src.match(/errorBody\(/g)).toHaveLength(2)
  })

  it('the client waits the shared timeout plus 5 s', () => {
    expect(read('./client.ts')).toContain('withTimeout(BRAIN_TIMEOUT_MS + 5_000, signal)')
    expect(read('./client.ts')).not.toContain('AbortSignal.any(')
  })

  it("answer's catch puts the error's line in the aside, through whyOf", () => {
    const src = read('../runtime/useHasu.ts')
    expect(src).toMatch(/fromRules\(reply\(t, ref\.current\), whyOf\(e, /)
    expect(src).not.toMatch(/fromRules\([^)]*navigator\.onLine === false\)/)
  })
})
