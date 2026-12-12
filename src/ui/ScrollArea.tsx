import { useEffect, useRef, type HTMLAttributes, type ReactNode, type Ref } from 'react'
import { byYou, IDLE_MS, scrollFor, thumbOf } from './thumb'

/** Keys that scroll a focused area. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

type Props = Omit<HTMLAttributes<HTMLDivElement>, 'className'> & {
  /** The outer box: its place in the layout, its border and background. */
  className?: string
  /** The scrolling box inside: its padding, its height limit, a mask. */
  viewClassName?: string
  viewRef?: Ref<HTMLDivElement>
  /** You scrolled it (wheel, touch, keys or the thumb), read after the content moved. Never a scroll by code. */
  onUserScroll?: (view: HTMLDivElement) => void
  children: ReactNode
}

/**
 * A scroll area with no system scrollbar (T32). A thin thumb fades in while you scroll, fades out
 * a moment after you stop, and can be dragged. When content grows and Hasu follows it, the thumb
 * moves but stays hidden. Scrolling and moving the thumb never re-render.
 */
export function ScrollArea({ className, viewClassName, viewRef, onUserScroll, children, ...rest }: Props) {
  const view = useRef<HTMLDivElement | null>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const user = useRef(onUserScroll)
  user.current = onUserScroll

  const setView = (el: HTMLDivElement | null) => {
    view.current = el
    if (typeof viewRef === 'function') viewRef(el)
    else if (viewRef) viewRef.current = el
  }

  useEffect(() => {
    const el = view.current
    const bar = thumb.current
    if (!el || !bar) return
    let input: number | undefined
    let idle: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    let held = false
    let drag: { y: number; top: number } | undefined

    const measure = () => ({ top: el.scrollTop, height: el.scrollHeight, view: el.clientHeight })
    const place = () => {
      frame = 0
      const t = thumbOf(measure())
      bar.hidden = !t
      if (!t) return
      bar.style.height = `${t.size}px`
      bar.style.translate = `0 ${t.offset}px`
    }
    const placeSoon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    const rest = () => {
      clearTimeout(idle)
      idle = setTimeout(() => {
        if (held || drag) return rest()
        delete bar.dataset.shown
      }, IDLE_MS)
    }
    const show = () => {
      if (!thumbOf(measure())) return
      bar.dataset.shown = ''
      rest()
    }
    // Input inside a nested scroll area is that area's, not this one's.
    const mine = (e: Event) => e.target instanceof Element && e.target.closest('.scroll-view') === el
    // Told from your input, a frame later, so a scroll by code (the stream following new
    // content) never counts as yours.
    let told = 0
    const tell = () => {
      if (!told) told = requestAnimationFrame(() => ((told = 0), user.current?.(el)))
    }
    const yours = () => {
      input = performance.now()
      tell()
    }
    const onTouch = (e: TouchEvent) => mine(e) && yours()
    const onKey = (e: KeyboardEvent) => mine(e) && SCROLL_KEYS.has(e.key) && yours()
    const onScroll = () => {
      placeSoon()
      if (byYou(input, performance.now())) show()
    }
    const onWheel = (e: WheelEvent) => {
      if (!mine(e)) return
      yours()
      show()
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      bar.setPointerCapture(e.pointerId)
      drag = { y: e.clientY, top: el.scrollTop }
      bar.dataset.dragging = ''
      show()
    }
    const onMove = (e: PointerEvent) => {
      if (!drag) return
      yours()
      el.scrollTop = drag.top + scrollFor(e.clientY - drag.y, measure())
    }
    const onUp = () => {
      drag = undefined
      delete bar.dataset.dragging
      rest()
    }
    const onEnter = () => {
      held = true
      if (bar.dataset.shown !== undefined) rest()
    }
    const onLeave = () => {
      held = false
    }

    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('wheel', onWheel, { passive: true })
    el.addEventListener('touchmove', onTouch, { passive: true })
    el.addEventListener('keydown', onKey)
    bar.addEventListener('pointerdown', onDown)
    bar.addEventListener('pointermove', onMove)
    bar.addEventListener('pointerup', onUp)
    bar.addEventListener('pointercancel', onUp)
    bar.addEventListener('pointerenter', onEnter)
    bar.addEventListener('pointerleave', onLeave)
    const ro = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(placeSoon)
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    place()
    return () => {
      ro?.disconnect()
      cancelAnimationFrame(frame)
      cancelAnimationFrame(told)
      clearTimeout(idle)
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchmove', onTouch)
      el.removeEventListener('keydown', onKey)
      bar.removeEventListener('pointerdown', onDown)
      bar.removeEventListener('pointermove', onMove)
      bar.removeEventListener('pointerup', onUp)
      bar.removeEventListener('pointercancel', onUp)
      bar.removeEventListener('pointerenter', onEnter)
      bar.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div className={`scroll-area${className ? ` ${className}` : ''}`}>
      <div {...rest} className={`scroll-view${viewClassName ? ` ${viewClassName}` : ''}`} ref={setView}>
        {children}
      </div>
      <div className="scroll-thumb" ref={thumb} aria-hidden hidden />
    </div>
  )
}
