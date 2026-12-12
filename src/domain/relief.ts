import { habitTotals } from './habits'
import type { DayRecord } from './journal'
import { persona } from './persona'
import { currentBlock } from './selectors'
import { at, hhmm } from './time'
import type { Block, BlockKind, Feeling, Learned, Relief, State, Step } from './types'

/**
 * "Too much": name what is happening, do one thing that fits, say if it helped, and Hasu learns.
 * Research and the evidence for each choice: docs/research/too-much-flow.md.
 */

export const FEELINGS: { id: Exclude<Feeling, 'unsure'>; label: string; hint: string }[] = [
  { id: 'many', label: 'Too many things', hint: 'The list or the day is too big' },
  { id: 'start', label: "Can't start", hint: 'I know what to do, and I do not do it' },
  { id: 'loop', label: 'Thoughts looping', hint: 'The same thought, again and again' },
  { id: 'wound', label: 'Angry or wound up', hint: 'Tense, hot, fast' },
  { id: 'loud', label: 'Too loud, too bright', hint: 'Noise, light, people' },
  { id: 'empty', label: 'Empty, shut down', hint: 'Nothing left. No questions' },
]

export const feelingLabel = (f: Feeling) => FEELINGS.find((x) => x.id === f)?.label ?? 'Not sure'

export type Measure = {
  id: string
  label: string
  /** For questions: "Did the 10-minute walk help?" */
  what: string
  /** guided: on the Too much screen. away: you leave, Hasu asks later. worry, shrink: Hasu does something for you. */
  mode: 'guided' | 'away' | 'worry' | 'shrink'
  /** Shown as the duration. For away, worry and shrink, also when Hasu asks. */
  minutes: number
  /** Guided timer. 0: no timer, you tap Done. */
  seconds?: number
  line: string
  /** Steps you tick, for a guided checklist. */
  items?: string[]
  /** Needs you to leave, or to be alone. Not on the school run, in a meeting, or with Nico. */
  alone?: boolean
}

export const MEASURES: Measure[] = [
  { id: 'shrink', label: 'Shrink today', what: 'shrinking today', mode: 'shrink', minutes: 20, line: 'Keep the one thing. The other focus blocks become buffer. Fixed times stay.' },
  { id: 'start2', label: '2-minute start', what: 'the 2-minute start', mode: 'guided', minutes: 2, seconds: 120, line: 'Do only this, for 2 minutes. Stopping after is allowed.' },
  { id: 'worry', label: 'Worry slot', what: 'the worry slot', mode: 'worry', minutes: 20, line: 'Write the thought in one line. Hasu keeps it and books a time for it.' },
  { id: 'walk', label: '10-minute walk', what: 'the 10-minute walk', mode: 'away', minutes: 10, alone: true, line: 'Shoes on. Walk outside, any direction. The phone can stay here.' },
  { id: 'name', label: 'Name the thought', what: 'naming the thought', mode: 'guided', minutes: 1, seconds: 60, line: 'Say it this way, out loud or in your head: "I am having the thought that …". 3 times, slowly.' },
  { id: 'exhale', label: 'Long exhale', what: 'the long exhale', mode: 'guided', minutes: 1, seconds: 60, line: 'In through the nose. One more short breath in. Then out slowly through the mouth.' },
  { id: 'stepaway', label: 'Step away, 5 min', what: 'stepping away', mode: 'away', minutes: 5, alone: true, line: 'Leave the room. Look at something far away.' },
  { id: 'cold', label: 'Cold water on the face', what: 'the cold water', mode: 'away', minutes: 2, line: 'Cold water on your face for 30 s. Only if that feels OK for your body.' },
  { id: 'input', label: 'Less input', what: 'less input', mode: 'guided', minutes: 1, seconds: 0, line: 'Three things. Tap each one when it is done.', items: ['Headphones on', 'Lights down, or eyes closed', 'Notifications off'] },
  { id: 'quietroom', label: 'Quiet room, 10 min', what: 'the quiet room', mode: 'away', minutes: 10, alone: true, line: 'Go somewhere quiet. Nothing to do there.' },
  { id: 'basics', label: 'Water and food', what: 'water and food', mode: 'away', minutes: 5, line: 'Drink a glass of water. If you last ate more than 3 h ago, eat something small.' },
]

export const measureOf = (id: string) => MEASURES.find((m) => m.id === id)

/** The evidence order for each state, before Hasu knows you. Best first. */
const PRIOR: Record<Feeling, string[]> = {
  many: ['shrink', 'exhale', 'walk'],
  start: ['start2', 'walk', 'exhale'],
  loop: ['worry', 'walk', 'name'],
  wound: ['exhale', 'stepaway', 'cold'],
  loud: ['input', 'quietroom', 'exhale'],
  unsure: ['basics', 'exhale', 'walk'],
  empty: [],
}

/** What you typed, as a state. 'ask': open the question. */
export const feelingOf = (text: string): Feeling | 'ask' | null => {
  const t = text.toLowerCase()
  if (/\b(shut ?down|meltdown|nothing left|i'?m empty|feel empty)\b/.test(t)) return 'empty'
  if (/too (loud|bright|noisy)|sensory|overstimulat/.test(t)) return 'loud'
  if (/loop|can'?t stop thinking|ruminat|spiral/.test(t)) return 'loop'
  if (/angry|furious|wound up|anxious|panic|irritat|\brage\b/.test(t)) return 'wound'
  if (/\bstuck\b|can'?t (start|begin|get going)|procrastinat|paraly/.test(t)) return 'start'
  if (/too many (things|tasks)|everything at once/.test(t)) return 'many'
  if (/too much|overwhelm|help me|\bi can'?t\b/.test(t)) return 'ask'
  return null
}

/**
 * What came before. Things in the day, not feelings: easier to name, and they repeat.
 * `after` reads in a sentence: "came after bad sleep".
 */
export const CAUSES: { id: string; label: string; after: string }[] = [
  { id: 'sleep', label: 'Bad sleep, tired', after: 'bad sleep' },
  { id: 'coffee', label: 'Coffee', after: 'coffee' },
  { id: 'body', label: 'Hungry or thirsty', after: 'being hungry or thirsty' },
  { id: 'people', label: 'Meetings, people', after: 'meetings or people' },
  { id: 'noise', label: 'Noise, light', after: 'noise or light' },
  { id: 'unclear', label: 'Unclear task', after: 'an unclear task' },
  { id: 'deadline', label: 'Deadline', after: 'a deadline' },
  { id: 'interrupt', label: 'Interrupted', after: 'an interruption' },
  { id: 'rush', label: 'Rushing between things', after: 'rushing' },
  { id: 'home', label: 'Home, Nico', after: 'something at home' },
  { id: 'screens', label: 'Long on screens', after: 'long screen time' },
  { id: 'said', label: 'Something someone said', after: 'something someone said' },
]

export const causeOf = (id: string) => CAUSES.find((c) => c.id === id)

/** The usual causes for each state, before Hasu knows yours. */
const USUAL: Record<Feeling, string[]> = {
  many: ['deadline', 'unclear', 'interrupt', 'people'],
  start: ['unclear', 'sleep', 'screens', 'deadline'],
  loop: ['said', 'people', 'deadline', 'sleep'],
  wound: ['interrupt', 'said', 'rush', 'body'],
  loud: ['noise', 'people', 'rush', 'screens'],
  empty: ['sleep', 'people', 'body', 'rush'],
  unsure: ['body', 'sleep', 'coffee', 'screens'],
}

/**
 * What Hasu already knows about today, so it never asks: your Open answers, your logs, your plan.
 * Only things it is sure of. A missing water log is not "thirsty".
 */
export const seenCauses = (s: State): string[] => {
  const b = currentBlock(s)
  const meeting = s.blocks.some((x) => x.kind === 'meeting' && x.start <= s.now && x.end >= s.now - 45)
  return [
    (s.today.sleep === 1 || s.today.energy === 1) && 'sleep',
    (habitTotals(s).coffee ?? 0) >= 3 && 'coffee',
    meeting && 'people',
    !!b && (b.kind === 'transition' || b.kind === 'routine') && 'rush',
    withKid(b) && 'home',
  ].filter((x): x is string => !!x)
}

/** Rated moments only. A skip says nothing about whether it helped. */
const rated = (r: { result?: string }) => r.result === 'better' || r.result === 'same' || r.result === 'worse'

/** Your answer wins over what Hasu saw. Undefined: nothing known. */
const causesOf = (r: { causes?: string[]; seen?: string[] }) => r.causes ?? (r.seen?.length ? r.seen : undefined)

const bump = (out: Learned, k: string, f?: (x: Learned[string]) => void) => {
  const x = (out[k] ??= { n: 0, better: 0, worse: 0 })
  x.n++
  f?.(x)
}

export const learn = (journal: DayRecord[]): Learned => {
  const out: Learned = {}
  // Signals: per "sig:signal:action", rated tries only. A skip or an unanswered Do says nothing.
  for (const day of journal)
    for (const x of day.signals ?? [])
      if (x.outcome === 'done' && x.helped !== undefined)
        bump(out, `sig:${x.signal}:${x.action}`, (k) => {
          if (x.helped) k.better++
          else k.worse++
        })
  for (const day of journal)
    for (const r of day.relief ?? []) {
      const why = causesOf(r)
      if (why) {
        bump(out, `why:${r.feeling}`)
        for (const c of why) bump(out, `why:${r.feeling}:${c}`)
      }
      if (!r.measure || !rated(r)) continue
      bump(out, `${r.feeling}:${r.measure}`, (x) => {
        if (r.result === 'better') x.better++
        if (r.result === 'worse') x.worse++
      })
    }
  return out
}

/** Memory plus today: moments of this state with a known cause, and how often each cause came first. */
const causeStats = (s: State, f: Feeling, skip?: string) => {
  let n = s.learned[`why:${f}`]?.n ?? 0
  const count: Record<string, number> = {}
  for (const c of CAUSES) count[c.id] = s.learned[`why:${f}:${c.id}`]?.n ?? 0
  for (const r of s.reliefs) {
    const why = r.feeling === f && r.id !== skip ? causesOf(r) : undefined
    if (!why) continue
    n++
    for (const c of why) count[c] = (count[c] ?? 0) + 1
  }
  return { n, count }
}

/**
 * The pattern, once there is one: "Thoughts looping came after bad sleep 4 of 6 times."
 * Needs 3 moments, and one cause in at least 2 of them and 40%.
 * `skip`: the moment happening now, so it does not count as proof of itself.
 */
export const patternLine = (s: State, f: Feeling, skip?: string): string | undefined => {
  const { n, count } = causeStats(s, f, skip)
  if (n < 3) return undefined
  const [top, k] = Object.entries(count).sort((a, b) => b[1] - a[1])[0] ?? []
  if (!top || k < 2 || k / n < 0.4) return undefined
  return `${feelingLabel(f)} came after ${causeOf(top)?.after ?? top} ${k} of ${n} times.`
}

/** Chips for "what came before?": what Hasu saw, then your usual ones, then the usual ones. At most 6. */
export const causeOptions = (s: State, f: Feeling, seen: string[] = []): string[] => {
  const { count } = causeStats(s, f)
  const yours = Object.entries(count)
    .filter(([, k]) => k > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c)
  return [...new Set([...seen, ...yours, ...USUAL[f]])].slice(0, 6)
}

/** "Hasu saw: bad sleep, 3 coffees." */
export const seenLine = (s: State, seen: string[] = []): string | undefined => {
  if (!seen.length) return undefined
  const words = seen.map((c) => (c === 'coffee' ? `${habitTotals(s).coffee} coffees` : (causeOf(c)?.after ?? c)))
  return `Hasu saw: ${words.join(', ')}.`
}

/** Memory plus today. */
const statOf = (s: State, f: Feeling, m: string) => {
  const x = { ...(s.learned[`${f}:${m}`] ?? { n: 0, better: 0, worse: 0 }) }
  for (const r of s.reliefs)
    if (r.feeling === f && r.chosen === m && rated(r)) {
      x.n++
      if (r.result === 'better') x.better++
      if (r.result === 'worse') x.worse++
    }
  return x
}

const withKid = (b?: Block) => !!b && b.title.includes(persona.kid)
const BUSY: BlockKind[] = ['transition', 'routine', 'meeting', 'quiet']

/** Up to 3 countermeasures for this state, best first. */
export const offers = (s: State, f: Feeling): string[] => {
  const b = currentBlock(s)
  const busy = !b || BUSY.includes(b.kind) || withKid(b)
  const triedToday = (m: string) => s.reliefs.some((r) => r.feeling === f && r.chosen === m && (r.result === 'same' || r.result === 'worse'))
  return PRIOR[f]
    .filter((m) => !(busy && measureOf(m)?.alone))
    .filter((m) => !triedToday(m))
    .filter((m) => {
      const x = statOf(s, f, m)
      return !(x.n >= 3 && x.worse * 2 >= x.n)
    })
    .map((m, i) => {
      const x = statOf(s, f, m)
      // Your own record counts once there are 3 tries. Before that, the evidence order.
      return { m, score: x.n >= 3 ? x.better / x.n : 0.6 - i * 0.1 }
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.m)
}

export const whyOf = (s: State, f: Feeling, m: string): string => {
  const x = statOf(s, f, m)
  if (!x.n) return 'You have not tried this yet.'
  const tried = x.n === 1 ? 'once' : `${x.n} times`
  return x.better ? `Helped you ${x.better} of ${x.n} ${x.n === 1 ? 'time' : 'times'}.` : `Tried ${tried}. It has not helped yet.`
}

export const worrySlot = (s: State) => (s.now < at('17:00') ? at('17:30') : Math.min(s.now + 60, at('21:00')))

export const current = (s: State): Relief | undefined => (s.relief ? s.reliefs.find((r) => r.id === s.relief!.id) : undefined)

/** The later focus blocks become buffer. The one you are in, or the next, keeps the one thing. */
export const shrinkBlocks = (s: State): Block[] => {
  const keep = s.blocks.find((b) => b.kind === 'focus' && b.end > s.now)
  return s.blocks.map((b) => {
    if (b === keep) return { ...b, title: s.today.one ?? b.title }
    if (b.kind === 'focus' && b.start >= s.now) return { ...b, kind: 'shallow', title: 'Buffer', hint: 'Nothing planned. Easy things, or rest.' }
    return b
  })
}

/** What Hasu says after you choose. `s` is the state after the choice. */
export const choseSteps = (s: State, r: Relief): Step[] => {
  const m = r.chosen && measureOf(r.chosen)
  if (r.chosen === 'none') return r.feeling === 'empty' ? [] : whySteps(s, r)
  if (!m) return []
  const ask = r.askAt ?? s.now
  switch (m.mode) {
    case 'away':
      return [{ type: 'say', text: `${m.label}. ${m.line} At ${hhmm(ask)} I will ask if it helped.` }]
    case 'worry': {
      const slot = s.reminders.at(-1)
      return [{ type: 'say', text: `Saved. ${slot ? `${hhmm(slot.at)} is booked for it.` : ''} Until then, it can wait.`.replace('  ', ' ') }]
    }
    case 'shrink': {
      const keep = s.blocks.find((b) => b.kind === 'focus' && b.end > s.now)
      const buffer = s.blocks.filter((b) => b.title === 'Buffer' && b.start >= s.now)
      const fixed = s.blocks.filter((b) => b.kind === 'transition' && b.start >= s.now)
      return [
        {
          type: 'card',
          card: {
            kind: 'brief',
            id: `shrink-${r.id}`,
            title: 'Today, smaller',
            at: s.now,
            status: 'open',
            points: [
              keep ? { tone: 'next', text: `Keep: ${keep.title}, ${hhmm(keep.start)}–${hhmm(keep.end)}.` } : { tone: 'next', text: 'Keep: nothing. Today is for getting through.' },
              ...(buffer.length ? [{ tone: 'calm' as const, text: `Buffer now: ${buffer.map((b) => hhmm(b.start)).join(', ')}.` }] : []),
              ...fixed.map((b) => ({ tone: 'risk' as const, text: `Still fixed: ${b.title}, ${hhmm(b.start)}.` })),
            ],
          },
        },
      ]
    }
    case 'guided':
      return []
  }
}

const checkCard = (s: State, r: Relief, what?: string): Extract<Step, { type: 'card' }>['card'] => ({
  kind: 'check',
  id: `check-${r.id}`,
  reliefId: r.id,
  what,
  step: what ? 'result' : 'why',
  options: causeOptions(s, r.feeling, r.seen),
  picked: r.seen ?? [],
  status: 'open',
})

/** "Just log it": only what came before. */
const whySteps = (s: State, r: Relief): Step[] => [{ type: 'card', text: 'Logged. What came before?', card: checkCard(s, r) }]

/** The check, when it is time: did it help, then what came before. */
export const checkSteps = (s: State, r: Relief): Step[] => {
  const m = r.chosen ? measureOf(r.chosen) : undefined
  if (!m) return []
  return [{ type: 'card', text: `Did ${m.what} help?`, card: checkCard(s, r, m.what) }]
}

/** Moments waiting for "did it help?". Never while Hasu is quiet for you. */
export const checksDue = (s: State): Relief[] =>
  s.hush
    ? []
    : s.reliefs.filter(
        (r) =>
          r.chosen &&
          r.chosen !== 'none' &&
          r.askAt !== undefined &&
          r.result === undefined &&
          s.now >= r.askAt &&
          !s.messages.some((m) => m.card?.id === `check-${r.id}`),
      )

/** For Close the day. */
export const reliefLine = (s: State): string | undefined => {
  const n = s.reliefs.length
  if (!n) return undefined
  const helped = [...new Set(s.reliefs.filter((r) => r.result === 'better').map((r) => measureOf(r.chosen!)?.label))].filter(Boolean)
  const count: Record<string, number> = {}
  for (const r of s.reliefs) for (const c of causesOf(r) ?? []) count[c] = (count[c] ?? 0) + 1
  const before = Object.entries(count)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([c]) => causeOf(c)?.after ?? c)
  return `${n === 1 ? 'Once' : `${n} times`}.${helped.length ? ` Helped: ${helped.join(', ')}.` : ''}${before.length ? ` Before it: ${before.join(', ')}.` : ''}`
}
