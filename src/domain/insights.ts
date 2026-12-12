import type { DayRecord } from './journal'
import { learn } from './relief'
import { actionOf, SIGNALS } from './signals'
import type { KeptInsight, Pattern, Signal, State, Step } from './types'

/**
 * Learning, made visible. Hasu counts days in the journal and proposes one pattern at a time,
 * at Close the day, always with its day counts. You keep it or drop it. Kept ones come back
 * when they apply: in Open, in replies, and in the Claude brain's context.
 * Patterns say what came with what, never what caused it. No medical claims.
 */

/** Below this, there is not enough memory to say anything. */
export const MIN_DAYS = 7
/** Each side of a comparison needs at least this many days. */
const MIN_SIDE = 3
/** The two sides must differ by at least this share of days. */
const MIN_GAP = 0.3

type Count = { n: number; of: number }
const count = <T,>(xs: T[], test: (x: T) => boolean): Count => ({ n: xs.filter(test).length, of: xs.length })
const share = (c: Count) => c.n / c.of

/** `a` is lower than `b` by enough to say so, on enough days. Returns the gap. */
const lower = (a: Count, b: Count) => (a.of >= MIN_SIDE && b.of >= MIN_SIDE && share(b) - share(a) >= MIN_GAP ? share(b) - share(a) : 0)

const nextDate = (date: string) => {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A day and the one after it, only when they are consecutive dates. */
const pairs = (j: DayRecord[]) =>
  j.flatMap((d, i) => {
    const next = j[i + 1]
    return next && next.date === nextDate(d.date) ? [[d, next] as const] : []
  })

const walked = (d: DayRecord) => (d.habits.move ?? 0) > 0

type Rule = (j: DayRecord[]) => Omit<Pattern, 'days'> | null

const RULES: Rule[] = [
  (j) => {
    const yes = j.filter(walked)
    const no = j.filter((d) => !walked(d))
    const a = count(yes, (d) => (d.habits.overthink ?? 0) > 0)
    const b = count(no, (d) => (d.habits.overthink ?? 0) > 0)
    const gap = lower(a, b)
    return gap
      ? {
          id: 'walk-overthink',
          text: `On the ${a.of} days you walked, overthinking came up on ${a.n}. On the ${b.of} days you did not, on ${b.n}.`,
          short: 'on days you walked, overthinking came up less',
          strength: gap,
        }
      : null
  },
  (j) => {
    const ps = pairs(j).filter(([, next]) => next.energy !== undefined)
    const good = ([, next]: readonly [DayRecord, DayRecord]) => next.energy === 3
    const b = count(
      ps.filter(([d]) => walked(d)),
      good,
    )
    const a = count(
      ps.filter(([d]) => !walked(d)),
      good,
    )
    const gap = lower(a, b)
    return gap
      ? {
          id: 'walk-energy',
          text: `The day after a walk, your energy was good on ${b.n} of ${b.of} days. After a day without one, on ${a.n} of ${a.of}.`,
          short: 'the day after a walk, your energy was better',
          strength: gap,
        }
      : null
  },
  (j) => {
    const ps = pairs(j).filter(([, next]) => next.sleep !== undefined)
    const bad = ([, next]: readonly [DayRecord, DayRecord]) => next.sleep === 1
    const b = count(
      ps.filter(([d]) => (d.habits.coffee ?? 0) >= 3),
      bad,
    )
    const a = count(
      ps.filter(([d]) => (d.habits.coffee ?? 0) < 3),
      bad,
    )
    const gap = lower(a, b)
    return gap
      ? {
          id: 'coffee-sleep',
          text: `After days with 3 or more coffees, you slept badly on ${b.n} of ${b.of} nights. After the other days, on ${a.n} of ${a.of}.`,
          short: 'after 3 or more coffees, you slept worse',
          strength: gap,
        }
      : null
  },
  (j) => {
    const days = j.filter((d) => d.one && d.oneDone !== undefined && d.sleep !== undefined)
    const a = count(
      days.filter((d) => d.sleep === 1),
      (d) => !!d.oneDone,
    )
    const b = count(
      days.filter((d) => d.sleep !== 1),
      (d) => !!d.oneDone,
    )
    const gap = lower(a, b)
    return gap
      ? {
          id: 'sleep-one',
          text: `On the ${a.of} days after bad sleep, the one thing got done on ${a.n}. On the other ${b.of}, on ${b.n}.`,
          short: 'after bad sleep, the one thing got done less often. Keep it small',
          strength: gap,
        }
      : null
  },
]

/** App switches per hour at the computer. Only days the tracker saw. */
const SWITCHY = 10
const switchy = (d: DayRecord) => (d.activity!.switches / Math.max(1, d.activity!.active)) * 60 >= SWITCHY

RULES.push((j) => {
  const days = j.filter((d) => d.activity && d.activity.active > 0)
  const thought = (d: DayRecord) => (d.habits.overthink ?? 0) > 0
  const b = count(days.filter(switchy), thought)
  const a = count(
    days.filter((d) => !switchy(d)),
    thought,
  )
  const gap = lower(a, b)
  return gap
    ? {
        id: 'switches-overthink',
        text: `On the ${b.of} workdays with ${SWITCHY} or more app switches an hour, overthinking came up on ${b.n}. On the other ${a.of}, on ${a.n}.`,
        short: 'on days with many app switches, overthinking came up more',
        strength: gap,
      }
    : null
})

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Per signal: the action that helped most, against the next one. Both need 3 rated tries. */
const helpRules: Rule[] = (Object.keys(SIGNALS) as Signal[]).map((signal) => (j) => {
  const l = learn(j)
  const tried = SIGNALS[signal].prior
    .map((id) => ({ id, x: l[`sig:${signal}:${id}`] }))
    .filter((t) => t.x && t.x.n >= MIN_SIDE)
    .map((t) => ({ id: t.id, n: t.x.n, better: t.x.better }))
    .sort((a, b) => b.better / b.n - a.better / a.n)
  const [best, next] = tried
  if (!best || !next) return null
  const gap = lower({ n: next.better, of: next.n }, { n: best.better, of: best.n })
  if (!gap) return null
  const what = (id: string) => actionOf(id)?.what ?? id
  return {
    id: `help-${signal}`,
    text: `When ${SIGNALS[signal].when}, ${what(best.id)} helped ${best.better} of ${best.n} times. ${capital(what(next.id))}, ${next.better} of ${next.n}.`,
    short: `when ${SIGNALS[signal].when}, ${what(best.id)} helped you most`,
    strength: gap,
  }
})

/** Every pattern the journal shows, strongest first. */
export const patternsOf = (j: DayRecord[]): Pattern[] => {
  if (j.length < MIN_DAYS) return []
  return [...RULES, ...helpRules]
    .map((r) => r(j))
    .filter((p): p is Omit<Pattern, 'days'> => !!p)
    .map((p) => ({ ...p, days: j.length }))
    .sort((a, b) => b.strength - a.strength)
}

/** The next pattern to propose: the strongest you have not kept or dropped. */
export const proposal = (s: Pick<State, 'patterns' | 'insights'>): Pattern | undefined => s.patterns.find((p) => !s.insights[p.id])

/** After Close: one card, or nothing. */
export const proposalSteps = (s: State): Step[] => {
  const p = proposal(s)
  if (!p || s.messages.some((m) => m.card?.kind === 'insight')) return []
  return [
    { type: 'say', text: `Day closed. One thing from your last ${p.days} days.` },
    { type: 'card', card: { kind: 'insight', id: 'insight', patternId: p.id, text: p.text, short: p.short, status: 'open' } },
  ]
}

type Choice = State['insights'][string]
type Kept = Pick<Pattern, 'id' | 'text' | 'short'>

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Kept, in either form: the bare 'kept' from before S20, or the stored object. A damaged entry is not. */
export const isKept = (v: Choice | undefined): boolean =>
  v === 'kept' || (isObject(v) && v.status === 'kept' && typeof v.short === 'string' && typeof v.text === 'string' && typeof v.on === 'string')

const stored = (v: Choice | undefined): KeptInsight | undefined => (isObject(v) && isKept(v) ? (v as KeptInsight) : undefined)

/** Kept and still shown by the journal, in pattern order. */
const kept = (s: Pick<State, 'patterns' | 'insights'>) => {
  const seen = new Set<string>()
  return s.patterns.filter((p) => isKept(s.insights[p.id]) && !seen.has(p.id) && seen.add(p.id))
}

/** Kept in the stored form, and no longer shown by the journal: oldest kept first, then by id. */
const notShown = (s: Pick<State, 'patterns' | 'insights'>) => {
  const shown = new Set(s.patterns.map((p) => p.id))
  return Object.entries(s.insights)
    .flatMap(([id, v]) => {
      const k = stored(v)
      return k && !shown.has(id) ? [{ id, k }] : []
    })
    .sort((a, b) => a.k.on.localeCompare(b.k.on) || a.id.localeCompare(b.id))
}

/**
 * Every kept insight you can still see and ask about: the ones the journal shows, then the ones it
 * no longer shows, from what they said when kept. Open and the coffee line read only the first.
 */
export const keptOf = (s: Pick<State, 'patterns' | 'insights'>): Kept[] => [
  ...kept(s),
  ...notShown(s).map(({ id, k }) => ({ id, text: k.text, short: k.short })),
]

/** Keep on a proposal: what it said, and the day. */
export const keptInsight = (card: { text: string; short: string }, date: string): KeptInsight => ({ status: 'kept', short: card.short, text: card.text, on: date })

/** Offered once: a stored kept insight not shown, not offered yet, with enough days in memory. */
const staleOne = (s: State) => (s.journalDays !== undefined && s.journalDays >= MIN_DAYS ? notShown(s).find(({ k }) => k.stale === undefined) : undefined)

/** At Close, when nothing is proposed: one kept insight the journal no longer shows, once. */
export const staleSteps = (s: State): Step[] => {
  const one = staleOne(s)
  if (!one || s.messages.some((m) => m.card?.kind === 'insight')) return []
  return [
    { type: 'say', text: 'Day closed.' },
    { type: 'do', action: { type: 'insightStale', patternId: one.id } },
    {
      type: 'card',
      card: {
        kind: 'insight',
        id: `insight-stale-${one.id}`,
        patternId: one.id,
        text: `This no longer shows in your last ${s.journalDays} days: ${one.k.short}.`,
        short: one.k.short,
        status: 'open',
        stale: true,
      },
    },
  ]
}

/** After a full Close: the proposal when there is one, else the stale offer, else nothing. */
export const closeInsightSteps = (s: State): Step[] => {
  const p = proposalSteps(s)
  return p.length ? p : staleSteps(s)
}

/** A kept insight the journal shows again loses its `stale` date, so it can be offered once more later. */
export const freshen = (insights: State['insights'], patterns: Pick<Pattern, 'id'>[]): State['insights'] => {
  const shown = new Set(patterns.map((p) => p.id))
  return Object.fromEntries(
    Object.entries(insights).map(([id, v]) => {
      const k = stored(v)
      if (!k || k.stale === undefined || !shown.has(id)) return [id, v]
      const { stale: _stale, ...rest } = k
      return [id, rest]
    }),
  )
}

/** When a kept insight is worth saying today. Ones with a condition go first, because they are rarer. */
const WHEN: Record<string, (s: State) => boolean> = {
  'sleep-one': (s) => s.today.sleep === 1,
}

/** The one kept insight that applies today, as a line for Open. */
export const insightLine = (s: State): string | undefined => {
  const ks = kept(s)
  // Which action helps is said on the signal's card, not at Open.
  const daily = ks.filter((k) => !k.id.startsWith('help-'))
  const p = daily.find((k) => WHEN[k.id]?.(s)) ?? daily.find((k) => !WHEN[k.id])
  return p ? `From what you kept: ${p.short}.` : undefined
}

export const keptLines = (s: Pick<State, 'patterns' | 'insights'>) => keptOf(s).map((p) => p.short)

export const keptOne = (s: Pick<State, 'patterns' | 'insights'>, id: string) => kept(s).find((p) => p.id === id)

export const learnedLine = (s: State) => {
  const ks = keptLines(s)
  if (!ks.length) return 'Nothing kept yet. At Close the day I propose one pattern when your days show one.'
  return `You kept ${ks.length}: ${ks.join('; ')}.`
}
