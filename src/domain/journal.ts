import { habitTotals } from './habits'
import { summaryOf, type DaySummary } from './activity'
import type { Feeling, Prev, Result, Scale, Signal, State } from './types'

/** One Too much moment, as memory keeps it. */
export type ReliefRecord = { feeling: Feeling; measure?: string; result?: Result; seen?: string[]; causes?: string[] }

/** One signal Hasu noticed, what it offered, and what you did. `helped` only when you said. */
export type SignalRecord = { signal: Signal; action: string; outcome: 'done' | 'skipped' | 'let go' | 'muted'; helped?: boolean }

/**
 * Hasu's memory of past days: one compact record per date. In the prototype it lives in the
 * browser, seeded with a mock history so the learning screens have something to learn from.
 */
export type DayRecord = {
  date: string
  weekday: string
  sleep?: Scale
  energy?: Scale
  one?: string
  oneDone?: boolean
  mood?: Scale
  habits: Record<string, number>
  wins: string[]
  breadcrumb: string | null
  closed: boolean
  /** Closed in the one-question version. */
  easy?: boolean
  relief?: ReliefRecord[]
  signals?: SignalRecord[]
  /** Time at the computer, as totals. No apps, no titles. */
  activity?: DaySummary
  /** Made-up history, not a day you lived. */
  mock?: true
}

const closeCard = (s: State) => s.messages.find((m) => m.card?.kind === 'wins')?.card

const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** What you did with a signal card: done, skipped, muted, or let go (an open one dismissed or passed, S21). */
const outcomeOf = (m: State['messages'][number]): SignalRecord['outcome'] | undefined => {
  const c = m.card
  if (c?.kind !== 'nudge') return undefined
  if (c.status === 'done' || c.status === 'skipped' || c.status === 'muted') return c.status
  return c.status === 'open' && (m.dismissed !== undefined || m.passed !== undefined) ? 'let go' : undefined
}

export const signalsOf = (s: Pick<State, 'messages'>): SignalRecord[] =>
  (s.messages ?? []).flatMap((m) => {
    const outcome = outcomeOf(m)
    return outcome && m.card?.kind === 'nudge' ? [defined({ signal: m.card.signal, action: m.card.action, outcome, helped: m.card.helped })] : []
  })

/** One signal's run through records in order: let go adds 1; done, skipped and muted start it again. */
const runOn = (run: number, x: SignalRecord) => (x.outcome === 'let go' ? run + 1 : 0)

/** Per signal, cards let go in a row on the days before `today`. Days without that signal do not break it. */
export const runsOf = (journal: DayRecord[], today: string): Partial<Record<Signal, number>> => {
  const out: Partial<Record<Signal, number>> = {}
  // A damaged day or record (not an object, no signal) is read past, never thrown on.
  for (const day of journal)
    if (day && typeof day === 'object' && day.date < today)
      for (const x of Array.isArray(day.signals) ? day.signals : [])
        if (x && typeof x === 'object' && typeof x.signal === 'string') out[x.signal] = runOn(out[x.signal] ?? 0, x)
  return out
}

/** The run from past days, continued through today's cards of `signal`. */
export const letGoRun = (s: Pick<State, 'messages' | 'runs'>, signal: Signal): number =>
  signalsOf(s)
    .filter((x) => x.signal === signal)
    .reduce(runOn, s.runs?.[signal] ?? 0)

export const recordOf = (s: State, date: string): DayRecord => {
  const close = closeCard(s)
  const signals = signalsOf(s)
  const closed = close?.kind === 'wins' && close.status === 'closed'
  return defined({
    date,
    weekday: s.weekday,
    sleep: s.today.sleep,
    energy: s.today.energy,
    one: s.today.one,
    oneDone: s.today.oneDone,
    mood: s.today.mood,
    habits: habitTotals(s),
    wins: s.wins,
    breadcrumb: s.breadcrumb,
    closed,
    easy: closed && close?.kind === 'wins' && close.easy ? true : undefined,
    relief: s.reliefs?.length ? s.reliefs.map((r) => defined({ feeling: r.feeling, measure: r.chosen, result: r.result, seen: r.seen, causes: r.causes })) : undefined,
    signals: signals.length ? signals : undefined,
    activity: summaryOf(s),
  })
}

const KEEP = 120

/** One record per date, oldest first. */
export const upsert = (j: DayRecord[], r: DayRecord): DayRecord[] =>
  [...j.filter((x) => x.date !== r.date), r].sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP)

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The last day before `d` that Hasu remembers. */
export const prevOf = (j: DayRecord[], d: Date): Prev | null => {
  const r = [...j].reverse().find((x) => x.date < keyOf(d))
  return r ? defined({ date: r.date, weekday: r.weekday, closed: r.closed, mood: r.mood }) : null
}

/** A saved day from another date goes into memory as it was left, closed or not. */
export const archive = (raw: string | null, j: DayRecord[], d: Date): DayRecord[] => {
  try {
    const saved = raw ? (JSON.parse(raw) as { key?: string; state?: State }) : null
    if (!saved?.key || !saved.state?.real || saved.key === keyOf(d)) return j
    return upsert(j, recordOf({ ...saved.state, habits: saved.state.habits ?? [], today: saved.state.today ?? {}, reliefs: saved.state.reliefs ?? [] }, saved.key))
  } catch {
    return j
  }
}

/** Mulberry32: the same mock history on every run. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const ONES = ['Review PR #482', 'Tokens RFC, section 4', 'Fix flaky cart.spec.ts', 'Pair with Alex on a11y', 'Clear the PR queue', 'Vite upgrade']
const WINS = ['Focus block 1', 'Morning routine', 'Bedtime routine', 'Reply to Sam', 'Focus block 2', 'Walk with Nico']
/**
 * Made-up Too much moments, by days ago. Built so the ranking has something to show:
 * for looping thoughts the walk helped 4 of 5 times, shrinking the day always helped.
 * And patterns in what came before: looping came after bad sleep 4 of 6 times, too many things after a deadline 3 of 3.
 */
const SEED_RELIEF: Record<number, ReliefRecord[]> = {
  20: [{ feeling: 'loop', measure: 'walk', result: 'better', causes: ['sleep'] }],
  18: [{ feeling: 'start', measure: 'start2', result: 'better', causes: ['unclear'] }],
  17: [{ feeling: 'loop', measure: 'worry', result: 'same', causes: ['said'] }],
  15: [{ feeling: 'many', measure: 'shrink', result: 'better', causes: ['deadline', 'interrupt'] }],
  13: [{ feeling: 'loop', measure: 'walk', result: 'better', causes: ['sleep', 'people'] }],
  12: [{ feeling: 'wound', measure: 'exhale', result: 'better', causes: ['interrupt'] }],
  10: [{ feeling: 'loop', measure: 'walk', result: 'same', causes: ['said'] }],
  9: [{ feeling: 'start', measure: 'start2', result: 'same', seen: ['sleep'] }],
  8: [{ feeling: 'many', measure: 'shrink', result: 'better', causes: ['deadline'] }, { feeling: 'empty', seen: ['sleep', 'people'] }],
  6: [{ feeling: 'loop', measure: 'walk', result: 'better', causes: ['sleep'] }],
  5: [{ feeling: 'wound', measure: 'exhale', result: 'worse', causes: ['interrupt', 'rush'] }],
  4: [{ feeling: 'start', measure: 'start2', result: 'better', causes: ['unclear'] }],
  3: [{ feeling: 'loop', measure: 'walk', result: 'better', seen: ['sleep', 'coffee'] }],
  2: [{ feeling: 'many', measure: 'shrink', result: 'better', causes: ['deadline'] }],
}

/**
 * Made-up signals, by days ago. For overthinking the walk helped 4 of 5 times and breathing 1 of 3.
 * Breaks after focus were often skipped. Water instead of a 4th coffee helped 2 of 3 times.
 */
const done = (signal: Signal, action: string, helped?: boolean): SignalRecord => defined({ signal, action, outcome: 'done' as const, helped })
const skip = (signal: Signal, action: string): SignalRecord => ({ signal, action, outcome: 'skipped' })
const SEED_SIGNALS: Record<number, SignalRecord[]> = {
  20: [done('overthink', 'walk', true), skip('break', 'stand')],
  19: [done('overthink', 'breathe', false), done('break', 'stand', true)],
  17: [done('coffee', 'water', true), skip('break', 'stand'), skip('break', 'stand')],
  16: [done('overthink', 'walk', true)],
  14: [done('overthink', 'breathe', false), done('break', 'stand', true)],
  12: [done('overthink', 'walk', false), done('coffee', 'water', false)],
  11: [done('break', 'pushups', true), skip('break', 'stand')],
  9: [done('overthink', 'walk', true), done('break', 'stand', true)],
  7: [done('overthink', 'breathe', true), done('coffee', 'water', true)],
  5: [done('overthink', 'walk', true), skip('break', 'stand'), done('break', 'pushups', true)],
  3: [done('late', 'walk', true)],
  2: [done('break', 'pushups', true), done('late', 'stop')],
}

const scale = (n: number) => Math.min(3, Math.max(1, Math.round(n))) as Scale

/**
 * 21 made-up days before `today`. Built with patterns for phase 4 to find:
 * walk days have less overthinking, and the day after a walk has more energy.
 */
/**
 * Saved memory. Only a first run (nothing saved, or unreadable) gets the mock history, so
 * learning has days to learn from; an empty memory (after Erase, T36) stays empty.
 */
export const journalOf = (raw: string | null, d: Date): DayRecord[] => {
  try {
    const j = JSON.parse(raw ?? 'null')
    // A day that is not a record (null, a string, no date) is dropped: nothing can read it (review R4-001).
    if (Array.isArray(j)) return j.filter((x) => !!x && typeof x === 'object' && !Array.isArray(x) && typeof x.date === 'string')
  } catch {
    // Unreadable memory starts over from the mock history.
  }
  return seedHistory(d)
}

export const seedHistory = (today: Date, days = 21): DayRecord[] => {
  const out: DayRecord[] = []
  let walkedBefore = false
  for (let i = days; i >= 1; i--) {
    const r = rng(i * 7919)
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    const weekend = d.getDay() === 0 || d.getDay() === 6
    const walked = r() < (weekend ? 0.7 : 0.45)
    const sleep = scale(1 + r() * 2.2 + (walkedBefore ? 0.4 : 0))
    const energy = scale(sleep - 0.4 + (walkedBefore ? 0.8 : 0) + r() * 0.6)
    const coffee = 1 + Math.floor(r() * 2) + (sleep === 1 ? 2 : 0)
    const overthink = walked ? Math.floor(r() * 2) : 2 + Math.floor(r() * 5)
    const one = weekend ? undefined : ONES[Math.floor(r() * ONES.length)]
    // Workdays only: about 5 h of focus blocks, with fewer deep minutes on days with many switches.
    const switches = weekend ? 0 : overthink >= 2 ? 70 + Math.floor(r() * 40) : 35 + Math.floor(r() * 25)
    const activity: DaySummary | undefined = weekend
      ? undefined
      : { focusPlanned: 300, focusDeep: Math.round(300 * (switches > 65 ? 0.45 : 0.68) + r() * 20), active: 380 + Math.floor(r() * 80), switches, longest: 50 + Math.floor(r() * 70) }
    out.push(
      defined({
        date: keyOf(d),
        weekday: d.toLocaleDateString('en-GB', { weekday: 'long' }),
        sleep,
        energy,
        one,
        oneDone: one ? r() < (energy === 3 ? 0.85 : energy === 2 ? 0.6 : 0.3) : undefined,
        mood: scale(energy + (walked ? 0.5 : -0.3)),
        habits: defined({
          coffee,
          water: 2 + Math.floor(r() * 5),
          move: walked ? 20 + Math.floor(r() * 26) : undefined,
          read: r() < 0.35 ? 10 + Math.floor(r() * 21) : undefined,
          overthink: overthink || undefined,
        }) as Record<string, number>,
        wins: WINS.filter(() => r() < 0.35),
        breadcrumb: null,
        closed: true,
        relief: SEED_RELIEF[i],
        signals: SEED_SIGNALS[i],
        activity,
        mock: true as const,
      }),
    )
    walkedBefore = walked
  }
  return out
}
