/**
 * The stream follows new content down while you are at the bottom: one glide at a time, aimed at
 * the bottom as it is on each frame, so content that keeps resizing while it runs never makes it
 * wobble (Stream.tsx).
 */

export type Scroller = { scrollTop: number; readonly scrollHeight: number; readonly clientHeight: number }

export type Glide = (
  opts: { onUpdate: (p: number) => void; onComplete: () => void; onStop: () => void },
) => { stop: () => void }

export const follower = (el: Scroller, pinned: () => boolean, glideBy: Glide) => {
  let glide: { stop: () => void } | undefined
  const bottom = () => el.scrollHeight - el.clientHeight
  const follow = () => {
    if (!pinned() || glide) return
    const from = el.scrollTop
    if (Math.abs(bottom() - from) < 1) return
    let ended = false
    const g = glideBy({
      onUpdate: (p) => {
        if (pinned()) el.scrollTop = from + (bottom() - from) * p
        else glide?.stop()
      },
      onComplete: () => {
        ended = true
        glide = undefined
        // Content that grew meanwhile gets the next glide; but only if this one moved: a hidden
        // panel can take no scrolling, and a glide that ends at once (animations skipped while
        // hidden) would start the next at once, forever. The next size change tries again.
        if (Math.abs(el.scrollTop - from) >= 1) follow()
      },
      onStop: () => {
        ended = true
        glide = undefined
      },
    })
    // A glide can end before it is even returned.
    if (!ended) glide = g
  }
  return { follow, stop: () => glide?.stop() }
}
