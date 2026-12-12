import { describe, expect, it } from 'vitest'
import { byYou, INSET, MIN, scrollFor, thumbOf } from './thumb'

const m = (top: number, height: number, view: number) => ({ top, height, view })

describe('the scroll area thumb', () => {
  it('there is none when everything fits', () => {
    expect(thumbOf(m(0, 400, 400))).toBeNull()
    expect(thumbOf(m(0, 400.5, 400))).toBeNull()
  })

  it('its length is the share of the content you see, inside the inset track', () => {
    const t = thumbOf(m(0, 800, 400))!
    const track = 400 - 2 * INSET
    expect(t.size).toBeCloseTo(track / 2)
    expect(t.offset).toBe(INSET)
  })

  it('at the bottom it touches the bottom of the track', () => {
    const t = thumbOf(m(400, 800, 400))!
    expect(t.offset + t.size).toBeCloseTo(400 - INSET)
  })

  it('it never gets too short to see or grab', () => {
    expect(thumbOf(m(0, 100_000, 400))!.size).toBe(MIN)
  })

  it('a scroll past the ends (rubber band) keeps it in the track', () => {
    expect(thumbOf(m(-30, 800, 400))!.offset).toBe(INSET)
    const t = thumbOf(m(460, 800, 400))!
    expect(t.offset + t.size).toBeCloseTo(400 - INSET)
  })

  it('dragging it moves the content by the same share', () => {
    const t = thumbOf(m(0, 800, 400))!
    const track = 400 - 2 * INSET
    // From top to bottom of the track scrolls the whole way.
    expect(scrollFor(track - t.size, m(0, 800, 400))).toBeCloseTo(400)
    expect(scrollFor(10, m(0, 400, 400))).toBe(0)
  })
})

describe('when it shows', () => {
  it('only for a scroll that follows your wheel, touch, key or drag', () => {
    expect(byYou(1_000, 1_100)).toBe(true)
    // Content growing and the stream following it is not you.
    expect(byYou(1_000, 1_600)).toBe(false)
    expect(byYou(undefined, 1_000)).toBe(false)
  })
})
