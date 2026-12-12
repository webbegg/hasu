import { schoolDay } from './day'
import { at } from './time'
import { chips, stepAfter } from './rituals'
import { seedHistory } from './journal'
import { current, learn, measureOf, offers, seenCauses, shrinkBlocks, worrySlot } from './relief'
import { canDismiss, currentBlock, isOpen, LATER_MAX, pausedNow } from './selectors'
import { refile, seedIdeas, textOf, UNSORTED } from './ideas'
import { lessOf } from './habits'
import { keptInsight, patternsOf } from './insights'
import { noticeOf, settled } from './notice'
import { passes, stamp } from './inbox'
import { daysAfter, MUTE_DAYS } from './signals'
import { activityOf, EMPTY_ACTIVITY, focusRate, track, type FocusRate } from './activity'
import type { Action, Block, Card, CardAction, Learned, MemoryItem, Message, Parked, Pattern, Prev, Relief, Result, Scale, State } from './types'

/** The mock Monday remembers a made-up past, so "helped you 4 of 5 times" shows from the start. */
let mockLearned: Learned | null = null
const mockMemory = () => (mockLearned ??= learn(seedHistory(new Date(2026, 10, 30))))
const MOCK_DATE = new Date(2026, 10, 30)
let mockPatterns: Pattern[] | null = null
let mockRate: FocusRate | null = null
const rateFor = (day: { real?: boolean; focusRate?: FocusRate | null }) => {
  const r = day.focusRate !== undefined ? day.focusRate : day.real ? null : (mockRate ??= focusRate(seedHistory(MOCK_DATE)))
  return r ? { focusRate: r } : {}
}

/** The mock Monday by default. A real day passes its own blocks (see live.ts). */
export const initialState = (
  now = at('07:10'),
  day: {
    real?: boolean
    weekday?: string
    blocks?: Block[]
    prev?: Prev | null
    learned?: Learned
    date?: string
    patterns?: Pattern[]
    focusRate?: FocusRate | null
  } = {},
): State => ({
  date: day.date ?? '2026-11-30',
  // The mock Monday learns from the made-up past, and you decide fresh each time.
  patterns: day.patterns ?? (day.real ? [] : (mockPatterns ??= patternsOf(seedHistory(MOCK_DATE)))),
  insights: {},
  // The mock Monday remembers made-up ideas. A real day gets yours from the runtime.
  ...(day.real ? { topics: [], ideas: [] } : seedIdeas(MOCK_DATE)),
  real: day.real ?? false,
  weekday: day.weekday ?? 'Monday',
  now,
  blocks: day.blocks ?? schoolDay(),
  messages: [],
  agent: { status: 'idle' },
  focus: null,
  overlay: 'none',
  parked: [],
  reminders: [],
  breadcrumb: null,
  wins: [],
  habits: [],
  today: {},
  // The mock Monday follows a Sunday that was never closed, so Open shows that path.
  prev: day.prev !== undefined ? day.prev : { date: 'mock-sunday', weekday: 'Sunday', closed: false },
  relief: null,
  reliefs: [],
  learned: day.learned ?? (day.real ? {} : mockMemory()),
  hush: false,
  sound: true,
  fired: [],
  activity: EMPTY_ACTIVITY,
  // The mock Monday plans from the made-up past. A real day passes its own.
  ...rateFor(day),
})

const mapCard = (s: State, id: string, fn: (c: Card) => Card): State => ({
  ...s,
  messages: s.messages.map((m) => (m.card?.id === id ? { ...m, card: fn(m.card) } : m)),
})

const applyCard = (s: State, cardId: string, a: CardAction): State => {
  const card = s.messages.find((m) => m.card?.id === cardId)?.card
  if (!card) return s

  switch (card.kind) {
    case 'memory': {
      if (a.type !== 'forget') return s
      const same = (i: MemoryItem) => i.id === a.itemId && i.source === a.source
      const row = card.items.find(same)
      if (!row || row.forgotten) return s
      const items = card.items.map((i) => (same(i) ? { id: i.id, source: i.source, text: '', forgotten: true as const } : i))
      const next = mapCard(s, cardId, () => ({ ...card, items }))
      if (row.source === 'insight') return { ...next, insights: { ...next.insights, [a.itemId]: 'rejected' } }
      // A note is deleted, with the parked copy a thought filed under a topic also has: linked by
      // id, or, for one parked before the link, by the same text as the note shows it.
      const text = s.ideas.find((i) => i.id === a.itemId)?.text ?? row.text
      const copy = (p: Parked) => (p.idea ? p.idea === a.itemId : textOf(p.text) === text)
      return { ...next, ideas: next.ideas.filter((i) => i.id !== a.itemId), parked: next.parked.filter((p) => !copy(p)) }
    }
    case 'checklist': {
      if (a.type !== 'toggle') return s
      const items = card.items.map((i) => (i.id === a.itemId ? { ...i, done: !i.done } : i))
      const status = items.every((i) => i.done) ? 'done' : 'open'
      const next = mapCard(s, cardId, () => ({ ...card, items, status }))
      return status === 'done' && card.status !== 'done' ? { ...next, wins: [...next.wins, card.title] } : next
    }
    case 'plan': {
      if (a.type === 'swap') {
        const items = card.items.map((i) => {
          if (i.id !== a.itemId || !i.alternates?.length) return i
          const [first, ...rest] = i.alternates
          return { ...i, ...first, alternates: [...rest, { label: i.label, detail: i.detail }] }
        })
        return mapCard(s, cardId, () => ({ ...card, items }))
      }
      if (a.type !== 'accept') return s
      const next = mapCard(s, cardId, () => ({ ...card, status: 'accepted' }))
      let i = 0
      const blocks = next.blocks.map((b) => {
        if (b.kind !== 'focus' || !card.items[i]) return b
        const item = card.items[i++]
        return { ...b, title: item.label, hint: item.detail }
      })
      return { ...next, blocks }
    }
    case 'approval': {
      const status =
        a.type === 'approve' ? 'sending' : a.type === 'sent' ? 'sent' : a.type === 'cancel' ? 'cancelled' : card.status
      const next = mapCard(s, cardId, () => ({ ...card, status }))
      return status === 'sent' ? { ...next, wins: [...next.wins, card.title] } : next
    }
    case 'choice':
      return a.type === 'choose' ? mapCard(s, cardId, () => ({ ...card, chosen: a.optionId })) : s
    case 'transition': {
      if (a.type === 'save') return { ...mapCard(s, cardId, () => ({ ...card, status: 'saved' })), breadcrumb: card.breadcrumb }
      if (a.type === 'skip') return mapCard(s, cardId, () => ({ ...card, status: 'skipped' }))
      return s
    }
    case 'brief':
      return a.type === 'read' ? mapCard(s, cardId, () => ({ ...card, status: 'read' })) : s
    case 'ideas':
      return s
    case 'nudge': {
      if (card.status === 'open') {
        if (a.type === 'accept') return mapCard(s, cardId, () => ({ ...card, status: 'asked' }))
        if (a.type === 'skip') return mapCard(s, cardId, () => ({ ...card, status: 'skipped' }))
        if (a.type === 'mute') {
          const until = daysAfter(s.date, MUTE_DAYS)
          if (!until) return mapCard(s, cardId, () => ({ ...card, status: 'muted' }))
          return { ...mapCard(s, cardId, () => ({ ...card, status: 'muted', until })), muted: { ...s.muted, [card.signal]: until } }
        }
        // No to "pause these cards?": the question goes, the card stays (S21).
        if (a.type === 'pick' && a.value === 'no' && card.pause === 'ask') return mapCard(s, cardId, () => ({ ...card, pause: 'no' }))
        return s
      }
      if (card.status !== 'asked') return s
      // Not answering "did it help?" is fine: it was done, nothing learned.
      if (a.type === 'skip') return mapCard(s, cardId, () => ({ ...card, status: 'done' }))
      if (a.type !== 'pick' || (a.value !== 'yes' && a.value !== 'no')) return s
      return mapCard(s, cardId, () => ({ ...card, status: 'done', helped: a.value === 'yes' }))
    }
    case 'answer':
      return card.status === 'open' && a.type === 'tap' ? mapCard(s, cardId, () => ({ ...card, status: 'done', picked: a.label })) : s
    case 'insight': {
      if (card.status !== 'open' || (a.type !== 'accept' && a.type !== 'cancel')) return s
      const choice = a.type === 'accept' ? 'kept' : 'rejected'
      // Keep on a stale offer leaves what is stored as it is, `stale` included (S20).
      const value = choice === 'rejected' ? 'rejected' : card.stale ? s.insights[card.patternId] ?? keptInsight(card, s.date) : keptInsight(card, s.date)
      return { ...mapCard(s, cardId, () => ({ ...card, status: choice })), insights: { ...s.insights, [card.patternId]: value } }
    }
    case 'wins': {
      if (card.status !== 'open') return s
      switch (a.type) {
        case 'close':
          return mapCard(s, cardId, () => ({ ...card, status: 'closed' }))
        case 'easy':
          return mapCard(s, cardId, () => ({ ...card, easy: true }))
        case 'pick': {
          if (a.value.startsWith('one:')) {
            const oneDone = a.value === 'one:done'
            return { ...mapCard(s, cardId, () => ({ ...card, oneDone })), today: { ...s.today, oneDone } }
          }
          const mood = Number(a.value.replace('mood:', '')) as Scale
          if (![1, 2, 3].includes(mood)) return s
          return { ...mapCard(s, cardId, () => ({ ...card, mood, status: 'closed' })), today: { ...s.today, mood } }
        }
        case 'toggle': {
          const chip = card.habits.find((h) => h.id === a.itemId)
          if (!chip) return s
          const on = !chip.on
          const habits = card.habits.map((h) => (h === chip ? { ...h, on, detail: undefined } : h))
          const next = mapCard(s, cardId, () => ({ ...card, habits }))
          return on
            ? { ...next, habits: [...next.habits, { id: `chip-${chip.id}-${next.habits.length}`, habit: chip.id, at: s.now, label: chip.label }] }
            : { ...next, habits: next.habits.filter((h) => h.habit !== chip.id) }
        }
        case 'more':
        case 'less': {
          // Only the log changes here: the chips are rebuilt from it in `reduce`.
          const chip = card.habits.find((h) => h.id === a.itemId)
          if (!chip || chip.count === undefined || (a.type === 'less' && chip.count === 0)) return s
          return {
            ...s,
            habits:
              a.type === 'more'
                ? [...s.habits, { id: `chip-${chip.id}-${s.habits.length}`, habit: chip.id, at: s.now, label: chip.label }]
                : lessOf(s.habits, chip.id),
          }
        }
        default:
          return s
      }
    }
    case 'check': {
      if (card.status !== 'open') return s
      if (card.step === 'why') {
        // Skip keeps what Hasu saw. Saving, even with nothing picked, is your answer.
        if (a.type === 'skip') return mapCard(s, cardId, () => ({ ...card, picked: [], status: 'done' }))
        if (a.type !== 'causes') return s
        const next = mapCard(s, cardId, () => ({ ...card, picked: a.values, status: 'done' }))
        return patchRelief(next, card.reliefId, { causes: a.values })
      }
      // Skipping "did it help?" ends it: no second question.
      if (a.type === 'skip') return patchRelief(mapCard(s, cardId, () => ({ ...card, result: 'skipped', status: 'done' })), card.reliefId, { result: 'skipped' })
      const result: Result | null = a.type === 'pick' && ['better', 'same', 'worse'].includes(a.value) ? (a.value as Result) : null
      if (!result) return s
      const next = mapCard(s, cardId, () => ({ ...card, result, step: 'why' }))
      return patchRelief(next, card.reliefId, { result })
    }
    case 'open': {
      if (card.status !== 'open') return s
      if (a.type === 'easy') return mapCard(s, cardId, () => ({ ...card, easy: true, step: 'energy' }))
      if (a.type !== 'pick' && a.type !== 'skip') return s
      let next = s
      const c = { ...card }
      if (a.type === 'pick') {
        const n = Number(a.value) as Scale
        switch (card.step) {
          case 'yesterday':
            if (a.value === 'close') return mapCard(s, cardId, () => ({ ...card, step: 'yesterday-mood' }))
            break
          case 'yesterday-mood':
            c.prevMood = n
            next = next.prev ? { ...next, prev: { ...next.prev, closed: true, mood: n } } : next
            break
          case 'sleep':
            c.sleep = n
            next = { ...next, today: { ...next.today, sleep: n } }
            break
          case 'energy':
            c.energy = n
            next = { ...next, today: { ...next.today, energy: n } }
            break
          case 'one':
            c.one = a.value
            next = { ...next, today: { ...next.today, one: a.value } }
            break
        }
      }
      const after = stepAfter(next, c, card.step)
      return mapCard(next, cardId, () => (after ? { ...c, step: after } : { ...c, status: 'done' }))
    }
  }
}

const patchRelief = (s: State, id: string | undefined, patch: Partial<Relief>): State =>
  id ? { ...s, reliefs: s.reliefs.map((r) => (r.id === id ? { ...r, ...patch } : r)) } : s

/** What waited moves to the end of the stream, so you read it now, in order. */
const release = (s: State, behindLine = false): State => {
  const kept = s.messages.filter((m) => !m.held)
  // Their expiry counts from now, the block they are released in (T41). At a focus block's end they
  // stay behind its "Block done" line; when you write in the quiet, they come back as they were.
  const released = s.messages.filter((m) => m.held).map((m) => stamp({ ...m, held: false, shown: s.now, ...(behindLine ? { released: true as const } : {}) }, s))
  return released.length ? { ...s, messages: [...kept, ...released] } : s
}

const reduceRelief = (s: State, a: Action): State => {
  const r = current(s)
  switch (a.type) {
    case 'relief':
      return { ...s, relief: { id: a.id, step: 'name' } }
    case 'feel': {
      const id = s.relief?.id ?? a.id
      const seen = seenCauses(s)
      const event: Relief = { id, at: s.now, feeling: a.feeling, block: currentBlock(s)?.kind, offered: offers(s, a.feeling), ...(seen.length ? { seen } : {}) }
      const next: State = {
        ...s,
        relief: { id, step: a.feeling === 'empty' ? 'quiet' : 'offer' },
        reliefs: [...s.reliefs.filter((x) => x.id !== id), event],
        hush: s.hush || a.feeling === 'empty',
      }
      // Looping thoughts are overthinking: the habit log learns from them too.
      return a.feeling === 'loop' ? { ...next, habits: [...next.habits, { id: `${id}-o`, habit: 'overthink', at: s.now, amount: 1 }] } : next
    }
    case 'reliefMore':
      return s.relief ? { ...s, relief: { ...s.relief, more: true } } : s
    case 'reliefChoose': {
      const m = measureOf(a.measure)
      if (!r || !s.relief || !m) return s
      const chosen = patchRelief(s, r.id, { chosen: m.id })
      switch (m.mode) {
        case 'guided':
        case 'worry':
          return { ...chosen, relief: { ...s.relief, step: 'doing' } }
        case 'away':
          return { ...patchRelief(chosen, r.id, { askAt: s.now + m.minutes }), relief: null }
        case 'shrink':
          return { ...patchRelief(chosen, r.id, { askAt: s.now + m.minutes }), relief: null, blocks: shrinkBlocks(s) }
      }
      return s
    }
    case 'reliefDone':
      return { ...patchRelief(s, r?.chosen ? r.id : undefined, { askAt: s.now + (a.after ?? 0) }), relief: null }
    case 'worry': {
      if (!r) return s
      const at = worrySlot(s)
      const next = { ...s, reminders: [...s.reminders, { id: a.id, text: `Think about this now: ${a.text}`, at, done: false }] }
      return { ...patchRelief(next, r.id, { askAt: s.now + (measureOf('worry')?.minutes ?? 20) }), relief: null }
    }
    case 'reliefLog':
      return { ...patchRelief(s, r?.id, { chosen: 'none' }), relief: null }
    case 'reliefClose':
      // Leaving a guided one is the same as finishing it: Hasu still asks how it went.
      if (s.relief?.step === 'doing') return reduceRelief(s, { type: 'reliefDone' })
      return { ...s, relief: null }
    default:
      return s
  }
}

/**
 * Time closes things on its own, without guilt: a routine past its deadline closes as it is,
 * and a transition saves your breadcrumb itself when it's time to go.
 */
/** The pause is over (T39): tracking starts again only when the pause stopped it. */
const resumed = (s: State): State => {
  // What came while paused waits in Hasu: it never comes late as a notice (review R3-003).
  const { pause, ...rest } = { ...s, messages: settled(s) }
  const x = activityOf(s)
  return pause?.tracking && x.paused ? { ...rest, activity: track(x, { t: 'resume', at: s.now }) } : rest
}

const expire = (s: State): State => {
  let breadcrumb = s.breadcrumb
  let changed = false
  const messages = s.messages.map((m) => {
    const c = m.card
    if (c?.kind === 'checklist' && c.status === 'open' && s.now >= c.due) {
      changed = true
      return { ...m, card: { ...c, status: 'lapsed' as const } }
    }
    if (c?.kind === 'transition' && c.status === 'open' && s.now >= c.at) {
      changed = true
      breadcrumb = c.breadcrumb
      return { ...m, card: { ...c, status: 'saved' as const } }
    }
    // A do card whose time went by passes (T41). One held in focus counts from its release.
    if (passes(m, s.now)) {
      changed = true
      return { ...m, passed: m.expires }
    }
    return m
  })
  return changed ? { ...s, messages, breadcrumb } : s
}

const withCardMessage = (s: State, cardId: string, f: (m: Message) => Message): State => {
  let changed = false
  const messages = s.messages.map((m) => {
    if (m.card?.id !== cardId) return m
    const next = f(m)
    changed ||= next !== m
    return next
  })
  return changed ? { ...s, messages } : s
}

/** When the day's habit log changes, an open Close card's chips follow it: chat, a tap, Too much. */
export const reduce = (s: State, a: Action): State => {
  const next = step(s, a)
  if (next.habits === s.habits) return next
  const wins = next.messages.find((m) => m.card?.kind === 'wins' && m.card.status === 'open')?.card
  return wins ? mapCard(next, wins.id, (c) => (c.kind === 'wins' ? { ...c, habits: chips(next, c.habits) } : c)) : next
}

const step = (s: State, a: Action): State => {
  switch (a.type) {
    case 'tick': {
      // A pause until a time ends at that time (T39).
      const t = expire({ ...s, now: a.now })
      return t.pause !== undefined && !pausedNow(t) ? resumed(t) : t
    }

    case 'pauseAll': {
      // A second pause moves the end; whether tracking starts again at it stays (review R3-001).
      if (pausedNow(s) && s.pause) return { ...s, pause: { ...s.pause, until: a.until } }
      const x = activityOf(s)
      const tracking = !x.paused
      return { ...s, pause: { until: a.until, tracking }, activity: tracking ? track(x, { t: 'pause', at: s.now }) : x }
    }

    case 'resumeAll':
      return s.pause === undefined ? s : resumed(s)

    case 'post': {
      // A reply to what you said is never held (T41).
      const shielded = (s.focus !== null || s.hush) && a.message.from === 'hasu' && !a.message.urgent && !a.message.reply
      // Hasu's rules set the envelope: source, why now, expiry (T41).
      return { ...s, messages: [...s.messages, stamp({ ...a.message, held: a.message.held ?? shielded }, s)] }
    }

    case 'stream':
      return {
        ...s,
        messages: s.messages.map((m) => (m.id === a.id ? { ...m, text: a.text, streaming: !a.done } : m)),
      }

    case 'agent':
      return { ...s, agent: { status: a.status, activity: a.activity } }

    case 'send': {
      // Writing ends the quiet of "empty, shut down": what waited comes back first.
      const s2 = s.hush ? { ...(s.focus ? s : release(s)), hush: false } : s
      return {
        ...s2,
        messages: [...s2.messages, { id: a.id, at: s.now, from: 'you', text: a.text, queued: s.agent.status === 'working', ...(a.regarding ? { regarding: a.regarding } : {}) }],
      }
    }

    case 'unqueue':
      return { ...s, messages: s.messages.map((m) => (m.queued && (!a.id || m.id === a.id) ? { ...m, queued: false } : m)) }

    case 'card':
      return applyCard(s, a.cardId, a.action)

    case 'focusStart': {
      const block = s.blocks.find((b) => b.id === a.blockId)
      if (!block) return s
      return { ...s, focus: { blockId: block.id, startedAt: s.now, endsAt: block.end }, overlay: 'focus' }
    }

    case 'focusEnd': {
      if (s.hush) return { ...s, focus: null, overlay: s.overlay === 'focus' ? 'none' : s.overlay }
      return { ...release(s, true), focus: null, overlay: s.overlay === 'focus' ? 'none' : s.overlay }
    }

    case 'park':
      return { ...s, parked: [...s.parked, { id: a.id, text: a.text, at: s.now, ...(a.idea ? { idea: a.idea } : {}) }] }

    case 'unpark':
      return s.parked.some((p) => p.id === a.id) ? { ...s, parked: s.parked.filter((p) => p.id !== a.id) } : s

    case 'overlay':
      return { ...s, overlay: a.overlay }

    case 'dismiss':
      return withCardMessage(s, a.cardId, (m) => (m.dismissed === undefined && m.card && canDismiss(m.card) ? { ...m, dismissed: s.now } : m))
    case 'undismiss': {
      // At most one open signal card: Undo does not bring a nudge back over a newer one.
      const other = s.messages.some((m) => m.card?.kind === 'nudge' && m.card.id !== a.cardId && m.dismissed === undefined && isOpen(m.card))
      return withCardMessage(s, a.cardId, (m) => (m.card?.kind === 'nudge' && other ? m : (({ dismissed: _, ...rest }) => rest)(m)))
    }
    case 'later':
      return withCardMessage(s, a.cardId, (m) =>
        (m.later?.times ?? 0) >= LATER_MAX || a.until <= s.now ? m : { ...m, later: { until: a.until, times: (m.later?.times ?? 0) + 1 } },
      )

    case 'fired':
      return { ...s, fired: [...new Set([...s.fired, ...a.ids])] }

    case 'noticed':
      return s.messages.some((m) => m.id === a.id && !m.noticed)
        ? { ...s, messages: s.messages.map((m) => (m.id === a.id ? { ...m, noticed: true } : m)) }
        : s

    case 'moveBlock': {
      const i = s.blocks.findIndex((b) => b.id === a.id)
      if (i < 0) return s
      const b = s.blocks[i]
      const moved = { ...b, start: a.start, end: a.start + (b.end - b.start) }
      const blocks = s.blocks.map((x, j) => {
        if (j === i) return moved
        if (j === i - 1) return { ...x, end: moved.start }
        if (j === i + 1) return { ...x, start: moved.end }
        return x
      })
      return { ...s, blocks }
    }

    case 'askedPause':
      return { ...s, asked: { ...s.asked, [a.signal]: true } }
    case 'insightStale': {
      const v = s.insights[a.patternId]
      return v && typeof v === 'object' ? { ...s, insights: { ...s.insights, [a.patternId]: { ...v, stale: s.date } } } : s
    }
    case 'remind':
      return { ...s, reminders: [...s.reminders, a.reminder] }

    case 'reminded':
      return { ...s, reminders: s.reminders.map((r) => (r.id === a.id ? { ...r, done: true } : r)) }

    case 'aheadSaid':
      return { ...s, reminders: s.reminders.map((r) => (r.id === a.id ? { ...r, ahead: true } : r)) }

    case 'win':
      return { ...s, wins: [...s.wins, a.text] }

    case 'sound':
      return { ...s, sound: a.on }
    case 'notices': {
      // Turned on or off, all or one kind (T35, T39): what waited stays in Hasu and never comes late as
      // a notice; only the one on screen stays, if its kind still comes (review R3-002).
      return { ...s, messages: settled(s, noticeOf(s)?.id), notices: a.notices }
    }

    // Your day (T36): today's habits follow at once; the plan itself starts with the next day.
    case 'plan':
      return { ...s, plan: a.plan }

    case 'breadcrumb':
      return { ...s, breadcrumb: a.text }

    case 'habit':
      return { ...s, habits: [...s.habits, a.log] }

    case 'unhabit':
      return { ...s, habits: s.habits.filter((h) => h.habit !== a.habit) }

    case 'today':
      return { ...s, today: { ...s.today, ...a.patch } }

    case 'prev':
      return s.prev ? { ...s, prev: { ...s.prev, ...a.patch } } : s

    case 'idea': {
      const topics = a.idea.topic === UNSORTED.id && !s.topics.some((t) => t.id === UNSORTED.id) ? [...s.topics, UNSORTED] : s.topics
      return { ...s, topics, ideas: [...s.ideas.filter((i) => i.id !== a.idea.id), a.idea] }
    }
    case 'refile': {
      const r = refile(s, a.ideaId, a.topic)
      return { ...s, topics: r.topics, ideas: r.ideas }
    }

    case 'relief':
    case 'feel':
    case 'reliefMore':
    case 'reliefChoose':
    case 'reliefDone':
    case 'reliefLog':
    case 'reliefClose':
    case 'worry':
      return reduceRelief(s, a)

    case 'reset':
      return { ...a.state, sound: s.sound, ...(s.notices ? { notices: s.notices } : {}) }
    case 'activity': {
      const activity = a.events.reduce(track, activityOf(s))
      // Tracking paused or resumed by you inside a pause until a time: its end leaves it as you set it.
      const yours = pausedNow(s) && s.pause?.tracking && a.events.some((e) => e.t === 'pause' || e.t === 'resume')
      return { ...s, activity, ...(yours && s.pause ? { pause: { ...s.pause, tracking: false } } : {}) }
    }
    case 'appKind': {
      const x = activityOf(s)
      const hidden = x.hidden.filter((h) => h !== a.app)
      const { [a.app]: _old, ...apps } = x.apps
      return { ...s, activity: a.kind === 'private' ? { ...x, apps, hidden: [...hidden, a.app] } : { ...x, hidden, apps: { ...apps, [a.app]: a.kind } } }
    }
    case 'appForget': {
      // Back to Hasu's own rule for it, and named again.
      const x = activityOf(s)
      const { [a.app]: _old, ...apps } = x.apps
      return { ...s, activity: { ...x, apps, hidden: x.hidden.filter((h) => h !== a.app) } }
    }
  }
}
