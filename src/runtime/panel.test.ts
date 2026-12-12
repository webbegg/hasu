import { describe, expect, it } from 'vitest'
import { growBy, quietWhileHidden, reportPaints } from './panel'

/** A document whose visibility the test flips. */
const fakeDoc = (hidden: boolean) => {
  const on = new Set<() => void>()
  return {
    hidden,
    addEventListener: (_: 'visibilitychange', f: () => void) => on.add(f),
    removeEventListener: (_: 'visibilitychange', f: () => void) => on.delete(f),
    flip(h: boolean) {
      this.hidden = h
      on.forEach((f) => f())
    },
    get listeners() {
      return on.size
    },
  }
}

/** Animation frames run only when the test says so. */
const fakeFrames = () => {
  let queue: (() => void)[] = []
  return {
    raf: (f: () => void) => void queue.push(f),
    run() {
      const q = queue
      queue = []
      q.forEach((f) => f())
    },
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('the menu bar panel shows finished content (smooth panel)', () => {
  it('reports a painted frame only after the first screen is ready and two frames have run', async () => {
    const doc = fakeDoc(false)
    const frames = fakeFrames()
    const calls: string[] = []
    let ready!: () => void
    reportPaints({ doc, raf: frames.raf, invoke: (c) => void calls.push(c), ready: new Promise<void>((r) => (ready = r)) })
    await tick()
    frames.run()
    expect(calls).toEqual([])
    ready()
    await tick()
    frames.run()
    expect(calls).toEqual([])
    frames.run()
    expect(calls).toEqual(['panel_painted'])
  })

  it('reports again each time the panel comes back on screen, and never while hidden', async () => {
    const doc = fakeDoc(true)
    const frames = fakeFrames()
    const calls: string[] = []
    const stop = reportPaints({ doc, raf: frames.raf, invoke: (c) => void calls.push(c), ready: Promise.resolve() })
    await tick()
    frames.run()
    frames.run()
    expect(calls).toEqual([])
    doc.flip(false)
    await tick()
    frames.run()
    frames.run()
    expect(calls).toEqual(['panel_painted'])
    stop()
    expect(doc.listeners).toBe(0)
  })

  it('skips motion while the panel is hidden and for the two frames before it is revealed', () => {
    const doc = fakeDoc(true)
    const frames = fakeFrames()
    const config: { skipAnimations?: boolean } = {}
    const stop = quietWhileHidden(doc, config, frames.raf)
    expect(config.skipAnimations).toBe(true)
    doc.flip(false)
    // What changed while hidden settles at once in these frames, before the panel slides in.
    expect(config.skipAnimations).toBe(true)
    frames.run()
    expect(config.skipAnimations).toBe(true)
    frames.run()
    expect(config.skipAnimations).toBe(false)
    doc.flip(true)
    expect(config.skipAnimations).toBe(true)
    stop()
    expect(doc.listeners).toBe(0)
  })

  it('a size change glides, but settles at once while quiet, and follows a moving size inside it', () => {
    expect(growBy({ from: 100, to: 124, quiet: false, inner: false })).toBe('glide')
    expect(growBy({ from: 100, to: 124, quiet: true, inner: false })).toBe('set')
    // A Grow inside is gliding: this one already follows it by layout (height auto), no write.
    expect(growBy({ from: 100, to: 124, quiet: false, inner: true })).toBe('follow')
    expect(growBy({ from: 124, to: 124, quiet: false, inner: false })).toBe('none')
  })
})
