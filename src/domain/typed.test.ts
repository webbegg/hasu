import { describe, expect, it } from 'vitest'
import { conventions } from '../mock/assistant'
import { initialState } from './machine'
import { at } from './time'
import { plain } from './typed'

// Found live (L36): macOS turns a typed ' into ’ in the Mac app's field, so "what’s next" was parked.
describe('what you type is read with plain quotes', () => {
  it('curly quotes become plain ones; nothing else changes', () => {
    expect(plain('what’s next')).toBe("what's next")
    expect(plain('‘a’ “b” don’t')).toBe('\'a\' "b" don\'t')
    expect(plain('ok — 09:30')).toBe('ok — 09:30')
  })

  it('so a rule phrase typed in the Mac app is answered by rule', () => {
    expect(conventions(plain('What’s next?'), initialState(at('09:30')))).not.toBeNull()
    expect(conventions(plain('where was I?'), initialState(at('09:30')))).not.toBeNull()
  })
})
