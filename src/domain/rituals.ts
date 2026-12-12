import { HABITS, habitLabel, habitList, habitTotals, isTimed } from './habits'
import { at } from './time'
import { reliefLine } from './relief'
import { ideasLine } from './ideas'
import { insightLine } from './insights'
import { activityLine, planLine } from './activity'
import { needsYou } from './selectors'
import type { Card, HabitChip, OpenStep, State, Step } from './types'

/**
 * The two rituals of every day. Both happen, and nothing in them is forced:
 * every question has Skip, and "too much" shrinks each one to a single question.
 */

/** Wake-up: the end of the night's quiet hours. */
export const wakeOf = (s: State) => s.blocks.find((b) => b.kind === 'quiet' && b.start === 0)?.end ?? at('07:00')
export const shutdownOf = (s: State) => s.blocks.find((b) => b.kind === 'shutdown')?.start ?? at('21:30')

/** Open is due from wake-up until shutdown, once a day, however late you arrive. */
export const openDue = (s: State) => s.now >= wakeOf(s) && s.now < shutdownOf(s) && !s.messages.some((m) => m.card?.kind === 'open')

const MOCK_ONES = ['Review PR #482', 'Tokens RFC, section 4', 'Fix flaky cart.spec.ts']

const ones = (s: State): string[] => {
  const out = [s.breadcrumb && `Continue: ${s.breadcrumb}`, ...s.parked.map((p) => p.text)].filter(Boolean) as string[]
  return (out.length || s.real ? out : MOCK_ONES).slice(0, 3)
}

const firstStep = (s: State): OpenStep => (s.prev && !s.prev.closed ? 'yesterday' : s.today.sleep ? 'energy' : 'sleep')

export const openSteps = (s: State): Step[] => {
  const kind = s.blocks.some((b) => b.id === 'school') ? 'school day' : 'free day'
  return [
    { type: 'say', text: `${s.now < at('12:00') ? 'Morning. ' : ''}${s.weekday}, ${kind}.` },
    {
      type: 'card',
      card: {
        kind: 'open',
        id: 'open',
        prev: s.prev && !s.prev.closed ? { weekday: s.prev.weekday } : undefined,
        step: firstStep(s),
        ones: ones(s),
        status: 'open',
      },
    },
  ]
}

/** The question after `step`, or null when Open is done. */
export const stepAfter = (s: State, card: Extract<Card, { kind: 'open' }>, step: OpenStep): OpenStep | null => {
  if (card.easy) return step === 'energy' ? null : 'energy'
  switch (step) {
    case 'yesterday':
    case 'yesterday-mood':
      return s.today.sleep ? 'energy' : 'sleep'
    case 'sleep':
      return 'energy'
    case 'energy':
      return 'one'
    case 'one':
      return null
  }
}

export const openedLine = (s: State): string => {
  const line =
    s.today.energy === 1
      ? 'Low energy. Only the one thing counts today. The rest can wait.'
      : s.today.one
        ? `Day open. The one thing: ${s.today.one}.`
        : 'Day open.'
  // One kept insight that applies today. Not in the one-question Open.
  const easy = s.messages.some((m) => m.card?.kind === 'open' && m.card.easy)
  const kept = easy ? undefined : insightLine(s)
  // The real focus rate, so the plan starts from what days give, not from hope.
  const plan = easy ? undefined : planLine(s)
  // Nothing waiting is a result worth saying, not an empty screen to read (T37).
  const clear = needsYou(s) === 0 ? 'Nothing else needs you now.' : undefined
  return [line, kept, plan, clear].filter(Boolean).join(' ')
}

/** The habit chips of Close, read from the day's log. The log is the truth; the chips follow it. */
export const chips = (s: State, before: HabitChip[] = []): HabitChip[] => {
  const totals = habitTotals(s)
  // A new habit you took back to 0 keeps its chip, its name and its kind.
  // Your habits from Settings first (T36), then any other used today.
  const mine = habitList(s).map((h) => h.id)
  // A habit added in chat ("log tea") and taken back to 0 keeps its chip; a removed one does not.
  const kept = before.filter((c) => !mine.includes(c.id) && !HABITS[c.id] && totals[c.id] === undefined)
  const ids = [...new Set([...mine, ...kept.map((c) => c.id), ...Object.keys(totals)])]
  return ids.map((id) => {
    const n = totals[id]
    const old = kept.find((c) => c.id === id)
    const label = old?.label ?? habitLabel(s, id)
    if (old) return { id, label, on: false, ...(old.count === undefined ? {} : { count: 0 }) }
    if (!isTimed(s, id)) return { id, label, on: (n ?? 0) > 0, count: n ?? 0 }
    return { id, label, detail: n ? `${n} min` : undefined, on: n !== undefined }
  })
}

export const closeSteps = (s: State): Step[] => [
  { type: 'think', activity: 'Collecting your day', ms: 1200 },
  {
    type: 'card',
    text: "Here's your day. Read it, then close it.",
    card: {
      kind: 'wins',
      id: 'wins',
      wins: s.wins.length ? s.wins : [`You got through a ${s.weekday}. That counts.`],
      parked: s.parked.map((p) => p.text),
      tomorrow:
        s.breadcrumb ?? (s.real ? 'Nothing saved. Tomorrow starts with the first focus block.' : 'Review PR #482, starting at the first unread file.'),
      habits: chips(s),
      one: s.today.one,
      relief: reliefLine(s),
      ideas: ideasLine(s),
      activity: activityLine(s),
      status: 'open',
    },
  },
]

/** The ritual card waiting for you, if any. */
export const openRitual = (s: State) => {
  const c = s.messages.find((m) => (m.card?.kind === 'open' && m.card.status === 'open') || (m.card?.kind === 'wins' && m.card.status === 'open'))?.card
  return c as Extract<Card, { kind: 'open' | 'wins' }> | undefined
}
