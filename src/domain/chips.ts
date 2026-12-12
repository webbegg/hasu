import type { State } from './types'

/**
 * Reply chips (T38): up to 3 taps under Hasu's last line, built by rule from Hasu's own lines.
 * Each chip is a phrase Hasu answers by rule (`conventions`), so a tap never waits on the model.
 * Nothing is stored: the chips are worked out from the stream as it is.
 */
export const CHIP_RULES: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^Tracking paused\./, () => ['Resume tracking']],
  [/^Paused until \d/, () => ['Resume']],
  [/^Tracking on\./, () => ['Where did my time go']],
  [/^From now on, .+ (?:is private|counts as)/, () => ['Where did my time go']],
  [/^Sounds off\./, () => ['Sounds on']],
  [/^Parked, under (.+?)\. It comes back/, (m) => ["What's next", `What do I have on ${m[1]}`]],
  [/^Parked: /, () => ["What's next"]],
  [/^(?:Day open\.|Low energy\.)/, () => ["What's next"]],
  [/^Noted as done: /, () => ["What's next"]],
  [/^Saved\. .*Back to /, () => ["What's next"]],
]

export const CHIPS_MAX = 3
/** A line older than this gets no chips: what you would say next has passed (a restored day, a long pause). */
export const CHIPS_FRESH = 30

export const chipsFor = (s: State): string[] => {
  if (s.agent.status !== 'idle' || s.overlay !== 'none' || s.relief) return []
  const last = s.messages.filter((m) => !m.held).at(-1)
  if (!last || last.from !== 'hasu' || last.card || last.streaming || !last.text || s.now - last.at > CHIPS_FRESH) return []
  for (const [re, chips] of CHIP_RULES) {
    const m = last.text.match(re)
    if (m) return chips(m).slice(0, CHIPS_MAX)
  }
  return []
}
