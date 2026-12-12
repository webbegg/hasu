import { describe, expect, it } from 'vitest'
import { recoverBy } from './Recover'

describe('a render error never leaves a blank panel', () => {
  it('reloads the page at once, the day is saved', () => {
    expect(recoverBy(undefined, 100_000)).toBe('reload')
  })

  it('a storage that cannot be read counts as no earlier error', () => {
    expect(recoverBy(Number('not a number'), 100_000)).toBe('reload')
  })

  it('but not in a loop: a second error within 10 s shows a quiet line with a Reload button', () => {
    expect(recoverBy(95_000, 100_000)).toBe('ask')
    expect(recoverBy(85_000, 100_000)).toBe('reload')
  })
})
