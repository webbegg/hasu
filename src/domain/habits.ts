import type { HabitDef, HabitLog, Scale, State } from './types'

/**
 * The habits Hasu knows from day one. You add another by using it ("log meditation 10 min").
 * `min` habits add up minutes, `count` habits add up times.
 */
export const HABITS: Record<string, { label: string; unit: 'count' | 'min' }> = {
  coffee: { label: 'Coffee', unit: 'count' },
  water: { label: 'Water', unit: 'count' },
  move: { label: 'Walk or exercise', unit: 'min' },
  read: { label: 'Reading', unit: 'min' },
  overthink: { label: 'Overthinking', unit: 'count' },
}

/** The habits Close counts until you change them in Settings (T36). */
export const DEFAULT_HABITS: HabitDef[] = Object.entries(HABITS).map(([id, h]) => ({ id, ...h }))

/** Your habits: from Settings, or the defaults. */
export const habitList = (s: Pick<State, 'plan'>): HabitDef[] => s.plan?.habits ?? DEFAULT_HABITS

export type Parsed = { habit: string; amount?: number; label?: string } | { sleep: Scale }

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 }
const num = (t?: string) => (t === undefined ? undefined : (WORDS[t] ?? Number(t)))
const MIN = String.raw`(?:\s+(?:for\s+)?(\d+)\s*(?:m|min|mins|minutes))?`

/** Short, literal phrases only. Anything longer is a sentence for the brain, not a log. */
export const parseHabit = (raw: string): Parsed | null => {
  const t = raw.trim().toLowerCase().replace(/[.!]+$/, '')

  const sleep = t.match(/^slept\s+(well|good|great|ok|okay|fine|badly|bad|poorly|terribly)$/)
  if (sleep) return { sleep: /well|good|great/.test(sleep[1]) ? 3 : /ok|fine/.test(sleep[1]) ? 2 : 1 }

  const drink = t.match(
    /^(?:i\s+)?(?:had|drank|drinking|another|one more)?\s*(\d+|a|an|one|two|three|four|five)?\s*(?:more\s+)?(?:(?:cups?|glass(?:es)?)\s+of\s+)?(coffees?|caf[eé]s?|espressos?|water)$/,
  )
  if (drink) return { habit: drink[2] === 'water' ? 'water' : 'coffee', amount: num(drink[1]) ?? 1 }

  const move = t.match(
    new RegExp(String.raw`^(?:i\s+)?(?:\d+\s+)?(?:walked|walk|went for a walk|a walk|ran|run|running|exercise|exercised|gym|push[- ]?ups|workout|worked out|yoga|biked|bike)${MIN}$`),
  )
  if (move) return { habit: 'move', amount: num(move[1]) }

  const read = t.match(new RegExp(String.raw`^(?:i\s+)?(?:read|reading)${MIN}$`))
  if (read) return { habit: 'read', amount: num(read[1]) }

  if (/^(?:overthinking|overthink|overthought|ruminating)(?: again)?$/.test(t)) return { habit: 'overthink', amount: 1 }

  const custom = t.match(new RegExp(String.raw`^log:?\s+([a-z][a-z ]{1,30}?)${MIN}$`))
  if (custom) {
    const name = custom[1].trim()
    return { habit: name.replace(/\s+/g, '-'), amount: num(custom[2]), label: name[0].toUpperCase() + name.slice(1) }
  }
  return null
}

const listed = (s: State, habit: string) => habitList(s).find((h) => h.id === habit)

export const habitLabel = (s: State, habit: string) =>
  listed(s, habit)?.label ??
  HABITS[habit]?.label ?? s.habits.find((h) => h.habit === habit && h.label)?.label ?? habit

/** Minutes or times. A new habit keeps the kind of its first log: "log stretch 10 min" is timed, "log tea" is counted. */
export const isTimed = (s: State, habit: string) =>
  listed(s, habit) ? listed(s, habit)!.unit === 'min' : HABITS[habit] ? HABITS[habit].unit === 'min' : s.habits.find((h) => h.habit === habit)?.amount !== undefined

/** Today's totals: times for counted habits, minutes for timed ones (a log without minutes counts as done, 0 min). */
export const habitTotals = (s: State): Record<string, number> => {
  const out: Record<string, number> = {}
  // A new habit's amount is always minutes, so a counted one counts each log once.
  const times = (h: HabitLog) => (HABITS[h.habit] ? (h.amount ?? 1) : 1)
  for (const h of s.habits) out[h.habit] = (out[h.habit] ?? 0) + (isTimed(s, h.habit) ? (h.amount ?? 0) : times(h))
  return out
}

/** One less of a counted habit: the last log gives one back, or goes when it was one. */
export const lessOf = (logs: HabitLog[], habit: string): HabitLog[] => {
  const i = logs.findLastIndex((h) => h.habit === habit)
  if (i < 0) return logs
  const n = logs[i].amount ?? 1
  return n > 1 ? logs.map((h, j) => (j === i ? { ...h, amount: n - 1 } : h)) : logs.filter((_, j) => j !== i)
}

/** The literal line Hasu says after a log. `s` is the state after the log. */
export const loggedLine = (s: State, log: HabitLog): string => {
  const label = habitLabel(s, log.habit)
  if (log.habit === 'overthink') return 'Overthinking noted. Noticing it is enough for now.'
  const total = habitTotals(s)[log.habit] ?? 0
  if (isTimed(s, log.habit))
    return log.amount ? `${label} logged, ${log.amount} min. ${total} min today.` : `${label} logged.`
  return `${label} logged. ${total} today.`
}

export const SLEEP_WORDS: Record<Scale, string> = { 1: 'slept badly', 2: 'slept OK', 3: 'slept well' }
