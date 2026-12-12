/**
 * The finish sound (T25, T42): once, and only when your own answer or Later emptied what waits.
 * A card that left by time (passed, expired, auto-saved) or a dismiss does not earn it. The home
 * lives all day, so a new top card forgets what you did to earlier ones (review R3-002).
 */
export type Finish = {
  /** The last top card. */
  last: string | null
  /** The card you last answered or set to Later, while it was the top card. */
  forward: string | null
  played: boolean
}

export const FINISH: Finish = { last: null, forward: null, played: false }

/** The top card now (`undefined` when nothing waits): the next state, and whether the sound plays. */
export const finishOn = (f: Finish, top: string | undefined): { f: Finish; play: boolean } => {
  if (top !== undefined) return { f: { last: top, forward: top === f.last ? f.forward : null, played: false }, play: false }
  const play = !f.played && f.last !== null && f.forward === f.last
  return { f: { ...f, played: true }, play }
}
