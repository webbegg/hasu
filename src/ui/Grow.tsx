import { MotionGlobalConfig } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { growBy } from '../runtime/panel'

/**
 * Its height follows its content in 180 ms, so content that changes size (a card that settles,
 * a row that comes or goes, a line being typed) never pushes what follows in one jump. It clips
 * only while it glides, so a card's glow stays whole the rest of the time.
 *
 * A CSS transition, set from the ResizeObserver callback (after layout, before paint): it starts
 * on the next frame from wherever the box is, and a new size mid-way bends it smoothly. The curve
 * starts gently, so no single frame leaps. While Hasu is quiet (the panel hidden or about to be
 * revealed) it is set at once; with a gliding `Grow` inside, it follows that one frame by frame.
 */
export function Grow({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = box.current
    const el = inner.current
    if (!b || !el || typeof ResizeObserver === 'undefined') return
    // The first size is taken as it is.
    b.style.height = `${el.offsetHeight}px`
    // The Grows around this one that it set to follow by layout while it glides.
    let lifted: HTMLElement[] = []
    // They hold their height in pixels again once nothing inside them glides: auto and that
    // height are the same at that moment, so nothing moves. Also when this one goes away mid-glide.
    const release = () => {
      for (const p of lifted) {
        const content = p.firstElementChild as HTMLElement | null
        if (p.style.height === 'auto' && content && !p.querySelector('[data-growing]')) p.style.height = `${content.offsetHeight}px`
      }
      lifted = []
    }
    const still = () => {
      b.style.overflow = ''
      delete b.dataset.growing
      release()
    }
    // Following a gliding Grow inside: once none glides, it holds its height in pixels again.
    // Auto and that height are the same at that moment, so nothing moves.
    const hold = () => {
      if (b.style.height === 'auto' && !el.querySelector('[data-growing]')) b.style.height = `${el.offsetHeight}px`
    }
    const settle = (e: TransitionEvent) => {
      if (e.propertyName !== 'height') return
      if (e.target === b) still()
      else hold()
    }
    b.addEventListener('transitionend', settle)
    b.addEventListener('transitioncancel', settle)
    const ro = new ResizeObserver(() => {
      const to = el.offsetHeight
      const how = growBy({
        from: parseFloat(b.style.height),
        to,
        quiet: !!MotionGlobalConfig.skipAnimations,
        inner: b.style.height === 'auto' && !!el.querySelector('[data-growing]'),
      })
      if (how === 'none' || how === 'follow') return
      if (b.style.height === 'auto') {
        // A Grow inside stopped without an event (removed mid-glide): hold this height first.
        b.style.height = `${to}px`
        return
      }
      if (how === 'set') {
        // On the next frame, outside the observer, so no enclosing observer is put off a frame.
        // Quiet frames are never seen, so the frame of delay is not either.
        requestAnimationFrame(() => {
          b.style.transition = 'none'
          b.style.height = `${el.offsetHeight}px`
          still()
        })
        return
      }
      // Grows around this one follow it by layout while it glides: their height is the same as
      // their content's at this moment, so switching to auto moves nothing. One already gliding
      // for its own reason keeps its glide.
      for (let p = b.parentElement?.closest<HTMLElement>('[data-grow]'); p; p = p.parentElement?.closest<HTMLElement>('[data-grow]')) {
        if (p.dataset.growing === undefined && !lifted.includes(p)) {
          p.style.transition = 'none'
          p.style.height = 'auto'
          lifted.push(p)
        }
      }
      b.dataset.growing = ''
      b.style.overflow = 'hidden'
      b.style.transition = 'height 180ms cubic-bezier(0.4, 0, 0.2, 1)'
      b.style.height = `${to}px`
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      b.removeEventListener('transitionend', settle)
      b.removeEventListener('transitioncancel', settle)
      still()
    }
  }, [])
  return (
    <div ref={box} className={className} data-grow="">
      {/* flow-root keeps the content's margins inside, so they are measured too. */}
      <div ref={inner} style={{ display: 'flow-root', position: 'relative' }}>
        {children}
      </div>
    </div>
  )
}
