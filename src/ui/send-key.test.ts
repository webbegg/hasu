import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sendKey } from './send-key'

/** S11: Enter sends, but never while an input method is still composing a character. */

const key = (k: string, o: { shiftKey?: boolean; isComposing?: boolean; keyCode?: number } = {}) => ({ key: k, shiftKey: false, isComposing: false, keyCode: 13, ...o })

describe('sendKey', () => {
  it('Enter sends', () => {
    expect(sendKey(key('Enter'))).toBe(true)
  })

  it('Shift+Enter is a new line', () => {
    expect(sendKey(key('Enter', { shiftKey: true }))).toBe(false)
  })

  it('Enter while composing (Japanese, Chinese, accents) does not send', () => {
    expect(sendKey(key('Enter', { isComposing: true }))).toBe(false)
    // Safari reports the composing Enter as keyCode 229 with isComposing false.
    expect(sendKey(key('Enter', { keyCode: 229 }))).toBe(false)
  })

  it('other keys do not send', () => {
    expect(sendKey(key('a'))).toBe(false)
  })

  it("the composer's Enter handler goes through it (F108)", () => {
    const dock = readFileSync(new URL('./Dock.tsx', import.meta.url), 'utf8')
    expect(dock).toMatch(/onKeyDown=\{\(e\) => \{\s*if \(sendKey\(e\.nativeEvent\)\)/)
  })
})
