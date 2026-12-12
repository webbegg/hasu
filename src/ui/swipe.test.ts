import { describe, expect, it } from 'vitest'
import { arrowOf, throwOf } from './swipe'

describe('throwOf: letting go of a dragged card', () => {
  it('past 120 px, or a quick fling, throws it; otherwise it goes back', () => {
    expect(throwOf(-121, 0)).toBe('left')
    expect(throwOf(121, 0)).toBe('right')
    expect(throwOf(-30, -700)).toBe('left')
    expect(throwOf(30, 700)).toBe('right')
    expect(throwOf(100, 200)).toBeNull()
  })
})

describe('arrowOf: the keys in the go-through view', () => {
  const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({ key: k, repeat: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...extra })
  it('left and right arrows only', () => {
    expect(arrowOf(key('ArrowLeft'))).toBe('left')
    expect(arrowOf(key('ArrowRight'))).toBe('right')
    expect(arrowOf(key('Enter'))).toBeNull()
  })
  it('never a held key, and never with a modifier', () => {
    expect(arrowOf(key('ArrowLeft', { repeat: true }))).toBeNull()
    expect(arrowOf(key('ArrowLeft', { metaKey: true }))).toBeNull()
    expect(arrowOf(key('ArrowRight', { altKey: true }))).toBeNull()
    expect(arrowOf(key('ArrowRight', { ctrlKey: true }))).toBeNull()
    expect(arrowOf(key('ArrowRight', { shiftKey: true }))).toBeNull()
  })
})
