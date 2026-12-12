import { habitTotals } from './habits'
import { persona } from './persona'
import { currentBlock } from './selectors'
import { duration, hhmm } from './time'
import { activityOf, deaf, justChanged, recent, runOf, stretchesOf } from './activity'
import { letGoRun } from './journal'
import { noticesOf } from './settings'
import type { Card, NoticeKind, Signal, State, Step } from './types'

/** The kind of notice an urgent nudge is (T39). */
const NUDGE_ABOUT: Partial<Record<Signal, NoticeKind>> = { late: 'dayEnd', hyperfocus: 'breaks', drift: 'breaks' }

/**
 * Signals: things Hasu notices on its own, and answers with one small action for your body.
 * One card, one action, Do or Skip. Hasu learns which action helps you, per signal.
 * Never piled up: one open at a time, at most 3 a day (the break after a focus block not counted),
 * the ones Hasu notices at least 2 h apart,
 * nothing while Hasu is quiet for you or the Too much screen is open.
 */

export type BodyAction = {
  id: string
  label: string
  /** In a sentence: "breathing, 60 s helped 3 of 4 times". */
  what: string
  line: string
  /** Needs you to leave: not in a meeting or on the road. */
  away?: boolean
}

export const ACTIONS: BodyAction[] = [
  { id: 'breathe', label: 'Breathe, 60 s', what: 'breathing, 60 s', line: 'In for 4, out for 6. Ten times. Eyes can stay open.' },
  { id: 'stand', label: 'Stand up, 2 min', what: 'standing up', line: 'Stand. Arms up. Look out of a window. Water if it is close.' },
  { id: 'pushups', label: '10 push-ups', what: '10 push-ups', line: 'On the floor, or against the desk. Slowly.' },
  { id: 'walk', label: '10-minute walk', what: 'the 10-minute walk', line: 'Outside, any direction. The phone can stay here.', away: true },
  { id: 'water', label: 'A glass of water', what: 'water instead', line: 'Water now. The next coffee can wait 2 hours.' },
  { id: 'stop', label: 'Stop for today', what: 'stopping', line: 'Write where you are in one line. Then close the laptop.' },
  { id: 'restart', label: '2 minutes on the task', what: '2 minutes on the task', line: 'Close the chat. Open the task. Two minutes only, then decide.' },
]

export const actionOf = (id: string) => ACTIONS.find((a) => a.id === id)

/** Why Hasu speaks, the actions it tries first, and how a pattern says it. */
export const SIGNALS: Record<Signal, { why: (title: string) => string; prior: string[]; when: string }> = {
  break: { why: (t) => `${t} is done. A break for your body.`, prior: ['stand', 'pushups', 'walk', 'breathe'], when: 'a focus block ended' },
  breaks: { why: () => 'That is 2 breaks skipped today. One short one, now.', prior: ['pushups', 'stand', 'breathe'], when: 'you skipped breaks' },
  late: { why: (t) => `It is after ${t} and focus is still on.`, prior: ['stop', 'walk', 'stand'], when: 'you worked past the end of your day' },
  stuck: { why: (t) => `${t} ended with no focus in it. Next block: start with 2 minutes only.`, prior: ['walk', 'pushups', 'breathe'], when: 'a focus block slipped' },
  coffee: { why: () => 'That is your 3rd coffee today.', prior: ['water', 'walk'], when: 'the 3rd coffee came' },
  overthink: { why: () => 'You marked overthinking.', prior: ['walk', 'breathe', 'pushups'], when: 'overthinking came up' },
  hyperfocus: { why: (t) => `${t} at the computer with no break.`, prior: ['stand', 'walk', 'pushups', 'breathe'], when: 'you worked a long stretch with no break' },
  drift: { why: (t) => t, prior: ['restart', 'stand', 'breathe'], when: 'a focus block went to messages' },
}

type Nudge = Extract<Card, { kind: 'nudge' }>
export const nudgesOf = (s: State): Nudge[] => s.messages.flatMap((m) => (m.card?.kind === 'nudge' ? [m.card] : []))

/** Memory plus today. Only tries you rated count. */
const statOf = (s: State, signal: Signal, action: string) => {
  const x = { ...(s.learned[`sig:${signal}:${action}`] ?? { n: 0, better: 0, worse: 0 }) }
  for (const c of nudgesOf(s))
    if (c.signal === signal && c.action === action && c.helped !== undefined) {
      x.n++
      if (c.helped) x.better++
      else x.worse++
    }
  return x
}

const MIN_TRIES = 3

/** The action for this signal: your record once there are 3 rated tries, the default order before. */
export const pickAction = (s: State, signal: Signal): string => {
  const b = currentBlock(s)
  const busy = !!b && (b.kind === 'meeting' || b.kind === 'transition')
  const ranked = SIGNALS[signal].prior
    .filter((id) => !(busy && actionOf(id)?.away))
    .map((id, i) => {
      const x = statOf(s, signal, id)
      return { id, score: x.n >= MIN_TRIES ? x.better / x.n : 0.6 - i * 0.1 }
    })
    .sort((a, b) => b.score - a.score)
  return ranked[0]?.id ?? SIGNALS[signal].prior[0]
}

/** "Helped you 3 of 4 times." Nothing before the first time it helped. */
export const evidenceOf = (s: State, signal: Signal, action: string): string | undefined => {
  const x = statOf(s, signal, action)
  return x.better ? `Helped you ${x.better} of ${x.n} ${x.n === 1 ? 'time' : 'times'}.` : undefined
}

const DAILY = 3

/** Noticed signal cards come at least this many minutes apart (S2, AGENTS.md). */
export const COOLDOWN = 120

/**
 * Signals Hasu notices on its own, the ones the cooldown counts (D1). Not `break` (tied to the block
 * end) and not the ones you log (`coffee`, `overthink`), which answer your own message.
 */
const noticed = (signal: Signal) => signal !== 'break' && signal !== 'coffee' && signal !== 'overthink'

/** The minute the last noticed card reached you: when it was posted, or released if it was held. */
const lastNoticed = (s: State): number | undefined =>
  s.messages.reduce<number | undefined>((last, m) => {
    if (m.card?.kind !== 'nudge' || !noticed(m.card.signal) || m.held) return last
    const t = m.shown ?? m.at
    return Number.isFinite(t) && (last === undefined || t > last) ? t : last
  }, undefined)

/** Not useful mutes a kind of card for this many days (T37). */
export const MUTE_DAYS = 14
/** Cards of one kind let go in a row before Hasu asks once whether to pause that kind (S21). */
const LET_GO_ASK = 3

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** The date `n` days after `date`, both YYYY-MM-DD. Null for a day without a real date. */
export const daysAfter = (date: string, n: number): string | null => {
  if (!ISO.test(date)) return null
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** "I will not show this kind again until 15 Dec." */
export const muteLine = (until: string): string => {
  const [y, m, d] = until.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `I will not show this kind again until ${day}.`
}

/** Muted until a date still to come. A day without a real date (YYYY-MM-DD) cannot compare, so it is not muted. */
const isMuted = (s: State, signal: Signal) => {
  const until = s.muted?.[signal]
  return !!until && ISO.test(s.date) && s.date < until
}
const isOpen = (c: Nudge) => c.status === 'open' || c.status === 'asked'

/** One card for a signal, or nothing when it would pile up. `block` makes it once per block. */
export const nudgeSteps = (s: State, signal: Signal, opts: { block?: string; key?: string; why?: string } = {}): Step[] => {
  const all = nudgesOf(s)
  const tag = opts.key ?? opts.block
  const id = `nudge-${signal}${tag ? `-${tag}` : ''}`
  // A dismissed or passed nudge is let go (T41); one set aside for Later still counts as open.
  const waiting = s.messages.some((m) => m.card?.kind === 'nudge' && m.dismissed === undefined && m.passed === undefined && isOpen(m.card))
  if (s.hush || s.relief || waiting || isMuted(s, signal) || all.some((c) => c.id === id)) return []
  if (signal !== 'break' && all.filter((c) => c.signal !== 'break').length >= DAILY) return []
  const last = noticed(signal) ? lastNoticed(s) : undefined
  if (last !== undefined && s.now - last < COOLDOWN) return []
  const title = s.blocks.find((b) => b.id === opts.block)?.title ?? 'Focus'
  const action = pickAction(s, signal)
  const evidence = evidenceOf(s, signal, action)
  // After 3 of this kind let go in a row: ask once ever whether to pause it (S21).
  const ask = !s.asked?.[signal] && letGoRun(s, signal) >= LET_GO_ASK
  return [
    {
      type: 'card',
      // These matter most while focus is on, so the focus shield lets them through.
      urgent: signal === 'late' || signal === 'hyperfocus' || signal === 'drift',
      ...(NUDGE_ABOUT[signal] ? { about: NUDGE_ABOUT[signal] } : {}),
      card: { kind: 'nudge', id, signal, action, why: opts.why ?? SIGNALS[signal].why(title), ...(evidence ? { evidence } : {}), status: 'open', ...(ask ? { pause: 'ask' as const } : {}) },
    },
    ...(ask ? [{ type: 'do' as const, action: { type: 'askedPause' as const, signal } }] : []),
  ]
}

/** A slipped block is only mentioned shortly after it ends. */
const STUCK_WINDOW = 30

export type SignalRule = { key: string; steps: Step[] }

/** Signals that follow the clock and the day. Logged ones (coffee, overthinking) come with the reply. */
export const signalRules = (s: State): SignalRule[] => {
  const out: SignalRule[] = []
  const add = (signal: Signal, block?: string, why?: string) => {
    const steps = nudgeSteps(s, signal, { block, why })
    if (steps.length) out.push({ key: `nudge-${signal}${block ? `-${block}` : ''}`, steps })
  }
  if (nudgesOf(s).filter((c) => c.signal === 'break' && c.status === 'skipped').length >= 2) add('breaks')
  // When work ends is yours to set (T35).
  const end = noticesOf(s).workEnd
  if (s.focus && s.now >= end) add('late', undefined, SIGNALS.late.why(hhmm(end)))
  for (const b of s.blocks) {
    if (b.kind !== 'focus' || s.now < b.end || s.now >= b.end + STUCK_WINDOW || s.focus?.blockId === b.id) continue
    // Hasu only knows a block slipped when it was open during it.
    const watched = s.messages.some((m) => m.at >= b.start && m.at < b.end)
    const focused = s.wins.some((w) => w.startsWith(`${b.title} ·`))
    if (watched && !focused) add('stuck', b.id)
  }
  return out
}

/** Hyperfocus: no break for as long as you set (2 h by default, T35). Said at the next app switch, or 30 min later at the latest. */
const HYPER_WAIT = 30
/** Drift: this much of the last 20 min of a focus block in messages and the browser. */
const DRIFT = 15
const DRIFT_SPAN = 20
/** Back: away at least this long. Said only in the first 2 minutes after you return. */
const BACK = 20

/** Signals from the activity tracker. Only at a good moment, and never when Hasu should be quiet. */
export const activityRules = (s: State): SignalRule[] => {
  const a = activityOf(s)
  if (s.hush || s.relief || a.paused || !a.cur || a.cur.cat === 'away' || deaf(a, s.now)) return []
  const out: SignalRule[] = []
  const b = currentBlock(s)
  const add = (signal: Signal, opts: { key: string; block?: string; why?: string }) => {
    const steps = nudgeSteps(s, signal, opts)
    if (steps.length) out.push({ key: `nudge-${signal}-${opts.key}`, steps })
  }

  const run = runOf(a, s.now)
  const hyper = noticesOf(s).breakAfter
  if (run >= hyper && (justChanged(a, s.now) || run >= hyper + HYPER_WAIT)) add('hyperfocus', { key: String(Math.round(s.now - run)), why: SIGNALS.hyperfocus.why(duration(run)) })

  if (b?.kind === 'focus' && s.now - b.start >= DRIFT_SPAN) {
    const x = recent(a, s.now, DRIFT_SPAN)
    const lost = (x.byCat.talk ?? 0) + (x.byCat.browse ?? 0)
    if (lost >= DRIFT)
      add('drift', { key: b.id, block: b.id, why: `${b.title}: ${Math.round(lost)} of the last ${DRIFT_SPAN} min in messages and the browser.` })
  }

  const all = stretchesOf(a, s.now)
  const gone = all.at(-2)
  if (justChanged(a, s.now) && gone?.cat === 'away' && gone.end === a.cur.start && gone.end - gone.start >= BACK && (b?.kind === 'focus' || b?.kind === 'shallow')) {
    const where = s.breadcrumb ? ` Where you stopped: ${s.breadcrumb}.` : ''
    out.push({
      key: `back-${Math.round(gone.start)}`,
      steps: [{ type: 'say', text: `You were away ${duration(gone.end - gone.start)}. ${b.title} runs until ${hhmm(b.end)}.${where}` }],
    })
  }
  return out
}

const CAME_OF: Record<Nudge['status'], (c: Nudge) => string> = {
  open: () => 'not answered yet',
  asked: () => 'doing it now',
  done: (c) => (c.helped === true ? 'done, it helped' : c.helped === false ? 'done, it did not help' : 'done'),
  skipped: () => 'skipped',
  muted: () => 'you said Not useful',
}

/** At most this many signals go to the model, the latest. */
const BRIEF_SIGNALS = 6

/**
 * Today's signals for the model's brief (T40): "10:45, a focus block ended: standing up, done, it helped".
 * Built by rules from the kind, the action and the answer, never from the card's own words.
 */
export const signalLines = (s: State): string[] =>
  s.messages
    // A damaged saved card (an unknown kind, no time) gives no line rather than a wrong one.
    .flatMap((m) =>
      m.card?.kind === 'nudge' && Object.hasOwn(SIGNALS, m.card.signal) && Number.isFinite(m.at) ? [{ at: m.at, c: m.card, gone: m.dismissed !== undefined || m.passed !== undefined }] : [],
    )
    .slice(-BRIEF_SIGNALS)
    .map(({ at, c, gone }) => {
      // A card you swiped away, or one that passed, was let go, not left waiting (S21).
      const came = gone && isOpen(c) ? 'let go' : Object.hasOwn(CAME_OF, c.status) ? CAME_OF[c.status](c) : 'not answered yet'
      return `${hhmm(at)}, ${SIGNALS[c.signal].when}: ${actionOf(c.action)?.what ?? 'an action'}, ${came}`
    })

/** For the logged signals: the reply to "coffee" or "overthinking" carries the card. */
export const loggedSignal = (before: State, after: State, habit: string): Signal | null => {
  if (habit === 'overthink') return 'overthink'
  if (habit === 'coffee' && (habitTotals(before).coffee ?? 0) < 3 && (habitTotals(after).coffee ?? 0) >= 3) return 'coffee'
  return null
}

/** Not with Nico: the walk is "with Nico" then. Kept simple: the label says it. */
export const actionLabel = (s: State, id: string) => {
  const a = actionOf(id)
  if (!a) return id
  const b = currentBlock(s)
  return a.id === 'walk' && b?.title.includes(persona.kid) ? `${a.label}, with ${persona.kid}` : a.label
}
