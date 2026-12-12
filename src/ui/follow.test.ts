import { describe, expect, it } from 'vitest'
import { follower, type Glide, type Scroller } from './follow'

/** A glide as motion runs it while Hasu is hidden (animations skipped): at its end at once. */
const instant: Glide = ({ onUpdate, onComplete }) => {
  onUpdate(1)
  onComplete()
  return { stop: () => {} }
}

describe('the stream following new content down', () => {
  it('reaches the bottom', () => {
    const el: Scroller = { scrollTop: 0, scrollHeight: 500, clientHeight: 300 }
    follower(el, () => true, instant).follow()
    expect(el.scrollTop).toBe(200)
  })

  it('a hidden panel that takes no scrolling never makes it loop: it tries once, and waits for the next size change', () => {
    // Settings in front: Hasu is the active app, so the hidden panel still lays out and reports
    // sizes, but ignores scrolling. A glide that ended at once used to start the next at once.
    let glides = 0
    const el: Scroller = { get scrollTop() { return 92 }, set scrollTop(_) {}, scrollHeight: 432, clientHeight: 300 }
    const f = follower(el, () => true, (o) => {
      if (++glides > 50) throw new Error('loops')
      return instant(o)
    })
    f.follow()
    expect(glides).toBe(1)
    // The next size change tries again.
    f.follow()
    expect(glides).toBe(2)
  })

  it('content that grew during a glide is followed by the next one', () => {
    const el = { scrollTop: 0, scrollHeight: 500, clientHeight: 300 }
    let grow = true
    follower(el, () => true, (o) => {
      o.onUpdate(1)
      if (grow) {
        grow = false
        el.scrollHeight = 700
      }
      o.onComplete()
      return { stop: () => {} }
    }).follow()
    expect(el.scrollTop).toBe(400)
  })
})
