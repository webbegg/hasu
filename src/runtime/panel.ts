/**
 * The menu bar panel (src-tauri/src/lib.rs) is placed on screen invisible, and fades in only
 * once Hasu tells it a frame has been painted. So the panel never shows a blank, half-styled or
 * stale frame. The shell waits a short time at most, so a slow frame never makes it feel late.
 */

type Doc = {
  hidden: boolean
  addEventListener: (t: 'visibilitychange', f: () => void) => void
  removeEventListener: (t: 'visibilitychange', f: () => void) => void
}

/**
 * Each time the page comes on screen, wait for the first screen (`ready`: rendered, the font
 * loaded), then two animation frames, so the frame on screen is the finished one. Then tell the
 * shell.
 */
export const reportPaints = ({
  doc,
  raf,
  invoke,
  ready,
}: {
  doc: Doc
  raf: (f: () => void) => void
  invoke: (cmd: string) => void
  ready: Promise<void>
}): (() => void) => {
  let done = false
  const paint = () =>
    void ready.then(() => {
      if (done || doc.hidden) return
      raf(() => raf(() => !done && invoke('panel_painted')))
    })
  const on = () => {
    if (!doc.hidden) paint()
  }
  on()
  doc.addEventListener('visibilitychange', on)
  return () => {
    done = true
    doc.removeEventListener('visibilitychange', on)
  }
}

/**
 * How a `Grow` box follows a new content height: it glides there, or is set at once while Hasu
 * is quiet (hidden, or about to be revealed). With a `Grow` inside it gliding, it follows that
 * one by layout (`height: auto`, set by the inner one), so it never lags behind it.
 */
export const growBy = ({ from, to, quiet, inner }: { from: number; to: number; quiet: boolean; inner: boolean }): 'glide' | 'set' | 'follow' | 'none' =>
  inner ? 'follow' : from === to ? 'none' : quiet ? 'set' : 'glide'

/**
 * While the panel is off screen, Motion skips its animations: a card or line that arrives then
 * is already in place when the panel opens, instead of playing in front of you.
 */
export const quietWhileHidden = (doc: Doc, config: { skipAnimations?: boolean }, raf: (f: () => void) => void): (() => void) => {
  // Back on screen, it stays quiet for the two frames before the panel is revealed
  // (`reportPaints`): what changed while hidden settles at once, out of sight.
  const on = () => {
    if (doc.hidden) config.skipAnimations = true
    else raf(() => raf(() => (config.skipAnimations = doc.hidden)))
  }
  on()
  doc.addEventListener('visibilitychange', on)
  return () => doc.removeEventListener('visibilitychange', on)
}
