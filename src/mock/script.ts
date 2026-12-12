import { persona } from '../domain/persona'
import { dayFor } from '../domain/day'
import { planOf } from '../domain/settings'
import { currentBlock, heldCount, pausedNow } from '../domain/selectors'
import { at, duration, hhmm } from '../domain/time'
import type { Minute, State, Step } from '../domain/types'
import { closeSteps, openDue, openSteps, shutdownOf, wakeOf } from '../domain/rituals'
import { checkSteps, checksDue } from '../domain/relief'
import { activityRules, nudgeSteps, signalRules } from '../domain/signals'

/** A scripted moment of the mock Monday. `at` can follow the day (pickup moves, warnings move). */
export type Scene = {
  id: string
  at: Minute | ((s: State) => Minute)
  steps: (s: State) => Step[]
  /** Made-up work content (PRs, Slack, CI). Never plays on a real day. */
  mock?: true
  /** Plays only when today's plan has this block. */
  needs?: string
}

/** Mock "where you stopped" notes, by task. A real backend reads the branch, the open file, the last commit. */
const notes: Record<string, string> = {
  'Review PR #482': '9 of 14 files read. Next: src/checkout/useCart.ts, your comment 3 is half written.',
  'Fix flaky cart.spec.ts': 'the retry in addToCart() hides the race. Next: remove the retry and wait for the /cart response.',
  'Write the tokens RFC': 'naming section done. Next: section 4, the migration plan.',
  'Pair with Alex on a11y audit': 'audit done up to the checkout form. Next: focus order in the address step.',
  'Upgrade Vite in the web app': 'dev server runs. Next: fix the 2 failing plugin tests.',
  'Clear PR review queue': '2 of 3 PRs approved. Next: #491.',
}
const whereYouAre = (s: State, blockId: string) => {
  const t = title(s, blockId)
  return `${t}: ${notes[t] ?? 'note where you stopped, in one line.'}`
}

/** When tomorrow's quiet hours end: a free day starts later, and a plan change starts tomorrow. */
const nextWake = (s: State) => {
  const [y, m, d] = (s.date ?? '').split('-').map(Number)
  if (!y || !m || !d) return wakeOf(s)
  return dayFor(new Date(y, m - 1, d + 1), planOf(s)).find((b) => b.kind === 'quiet' && b.start === 0)?.end ?? wakeOf(s)
}
/** A card about a time comes at least this many minutes before it, or not at all (T38). */
export const LEAD_MIN = 15

const start = (s: State, id: string) => s.blocks.find((b) => b.id === id)?.start ?? 0
const title = (s: State, id: string) => s.blocks.find((b) => b.id === id)?.title ?? id
const sceneAt = (e: Scene, s: State) => (typeof e.at === 'function' ? e.at(s) : e.at)
const playable = (e: Scene, s: State) => !(s.real && e.mock) && (!e.needs || s.blocks.some((b) => b.id === e.needs))

const focusStart = (id: string): Scene['steps'] => (s) => {
  // An unanswered plan is locked as proposed when work starts. It's internal, and you can still change it by asking.
  const plan = s.messages.find((m) => m.card?.kind === 'plan' && m.card.status === 'open')?.card
  const lock: Step[] = plan
    ? [
        { type: 'do', action: { type: 'card', cardId: plan.id, action: { type: 'accept' } } },
        { type: 'say', text: "I locked Today's 3 as proposed. To change it, tell me." },
      ]
    : []
  return [
    ...lock,
    {
      type: 'say',
      text: (now) => {
        const b = now.blocks.find((x) => x.id === id)!
        return `Focus block: ${b.title}. Until ${hhmm(b.end)}. Press F to start. I'll hold messages while you focus.`
      },
    },
  ]
}

export const scenes: Scene[] = [
  {
    id: 'morning',
    at: (s) => start(s, 'morning') + 15,
    needs: 'school',
    steps: (s) => [
      { type: 'say', text: `Morning routine. Leave at 08:15, in ${duration(at('08:15') - s.now)}.` },
      {
        type: 'card',
        text: s.real ? undefined : 'PE today, so the sports bag is on the list.',
        card: {
          kind: 'checklist',
          id: 'morning',
          title: 'Morning routine',
          due: at('08:15'),
          status: 'open',
          items: [
            { id: 'breakfast', label: 'Breakfast', done: false },
            { id: 'teeth', label: 'Teeth', done: false },
            { id: 'dressed', label: 'Get dressed', done: false },
            { id: 'backpack', label: 'Backpack and water bottle', done: false },
            ...(s.real ? [] : [{ id: 'pe', label: 'Sports bag', done: false }]),
            { id: 'shoes', label: 'Shoes and jacket', done: false },
          ],
        },
      },
    ],
  },
  {
    id: 'leave-t10',
    at: at('08:05'),
    needs: 'school',
    steps: (s) => {
      const m = s.messages.find((x) => x.card?.id === 'morning')?.card
      const left = m?.kind === 'checklist' ? m.items.filter((i) => !i.done) : []
      return [
        {
          type: 'say',
          urgent: true,
          about: 'leave',
          text: left.length ? `10 min to leave. Still open: ${left.map((i) => i.label.toLowerCase()).join(', ')}.` : '10 min to leave. Everything is done.',
        },
      ]
    },
  },
  { id: 'leave-now', at: at('08:15'), needs: 'school', steps: () => [{ type: 'say', urgent: true, about: 'leave', text: 'Leave now. Drop-off at 08:30.' }] },
  {
    id: 'plan',
    at: at('08:50'),
    mock: true,
    steps: () => [
      { type: 'think', activity: 'Reading GitHub, Slack and Jira', ms: 1800 },
      {
        type: 'card',
        text: 'This is my proposal for today. The first block starts at 09:10.',
        card: {
          kind: 'plan',
          id: 'plan',
          title: "Today's 3",
          status: 'open',
          items: [
            {
              id: 'p1',
              label: 'Review PR #482',
              detail: 'Checkout refactor · Ana asked yesterday · 14 files',
              alternates: [{ label: 'Pair with Alex on a11y audit', detail: 'Alex asked for 1 h this week' }],
            },
            {
              id: 'p2',
              label: 'Fix flaky cart.spec.ts',
              detail: 'Failed 3 of the last 10 runs on main',
              alternates: [{ label: 'Upgrade Vite in the web app', detail: 'Ticket WEB-311 · no deadline' }],
            },
            {
              id: 'p3',
              label: 'Write the tokens RFC',
              detail: 'Due Wednesday · outline exists',
              alternates: [{ label: 'Clear PR review queue', detail: '3 small PRs waiting' }],
            },
          ],
        },
      },
    ],
  },
  { id: 'focus1', at: at('09:10'), needs: 'focus1', steps: focusStart('focus1') },
  {
    id: 'sam',
    at: at('09:40'),
    mock: true,
    steps: () => [
      { type: 'think', activity: `Reading ${persona.team}`, ms: 900 },
      {
        type: 'card',
        text: `${persona.colleague} asked in ${persona.team}: "--color-surface-1 or --surface-1?" I drafted an answer from your RFC outline.`,
        card: {
          kind: 'approval',
          id: 'sam',
          service: 'slack',
          verb: 'Send',
          title: `Reply to ${persona.colleague}`,
          to: `${persona.colleague} · ${persona.team}`,
          body: "Let's go with --surface-1. It matches the spacing scale (--space-1). I'll put it in the RFC today.",
          status: 'open',
        },
      },
    ],
  },
  {
    id: 'ci',
    at: at('10:05'),
    mock: true,
    steps: () => [{ type: 'say', text: "CI on main is red again: cart.spec.ts. It's already on Today's 3, so there's nothing new to do." }],
  },
  {
    id: 'brief',
    at: at('11:20'),
    mock: true,
    steps: () => [
      { type: 'think', activity: 'Reading the sync agenda', ms: 1100 },
      {
        type: 'card',
        urgent: true,
        about: 'leave',
        text: 'Product sync in 10 min. 3 points, nothing else.',
        card: {
          kind: 'brief',
          id: 'brief',
          title: 'Product sync · 11:30',
          at: at('11:30'),
          status: 'open',
          points: [
            { tone: 'next', text: 'Ask: is the checkout launch still on 12 Dec?' },
            { tone: 'risk', text: 'Say: the flaky e2e test can block the release branch.' },
            { tone: 'calm', text: "You don't present anything. You're there to listen." },
          ],
        },
      },
    ],
  },
  { id: 'focus2', at: at('12:00'), needs: 'focus2', steps: focusStart('focus2') },
  {
    id: 'lunch',
    at: at('13:00'),
    needs: 'lunch',
    steps: (s) => [
      { type: 'say', urgent: true, about: 'breaks', text: 'Lunch. Away from the screen until 13:45.' },
      ...(s.parked.length
        ? [{ type: 'say' as const, text: `You parked ${s.parked.length} ${s.parked.length === 1 ? 'thought' : 'thoughts'}. They come back at ${hhmm(shutdownOf(s))}.` }]
        : []),
    ],
  },
  { id: 'focus3', at: at('13:45'), needs: 'focus3', steps: focusStart('focus3') },
  {
    id: 'pickup-t20',
    at: (s) => start(s, 'pickup') - 20,
    needs: 'pickup',
    // Too close to the time to act on (Hasu was closed, the clock jumped): the 10-minute line covers it.
    steps: (s) => start(s, 'pickup') - s.now < LEAD_MIN ? [] : s.real ? [
      // No made-up notes on a real day: Hasu can't see your editor yet, so it asks for the one line.
      { type: 'say', urgent: true, about: 'leave', text: `Pickup: leave at ${hhmm(start(s, 'pickup'))}, in ${start(s, 'pickup') - s.now} min. Write where you stopped, starting with "stopped:", and I'll show it when you're back.` },
    ] : [
      {
        type: 'card',
        urgent: true,
        about: 'leave',
        text: `Pickup: leave at ${hhmm(start(s, 'pickup'))}, in ${start(s, 'pickup') - s.now} min. Should I save where you are?`,
        card: {
          kind: 'transition',
          id: 'pickup',
          title: 'Leave for pickup',
          at: start(s, 'pickup'),
          status: 'open',
          breadcrumb: whereYouAre(s, 'focus3'),
        },
      },
    ],
  },
  { id: 'pickup-t10', at: (s) => start(s, 'pickup') - 10, needs: 'pickup', steps: (s) => [{ type: 'say', urgent: true, about: 'leave', text: `${Math.max(1, Math.min(10, start(s, 'pickup') - s.now))} min. Commit or stash now.` }] },
  {
    id: 'pickup-now',
    at: (s) => start(s, 'pickup'),
    needs: 'pickup',
    steps: (s) => {
      const hint = s.blocks.find((b) => b.id === 'pickup')?.hint
      return [{ type: 'say', urgent: true, about: 'leave', text: hint ? `Leave now. ${hint[0].toUpperCase()}${hint.slice(1)}.` : 'Leave now.' }]
    },
  },
  {
    id: 'home',
    at: (s) => start(s, 'home'),
    needs: 'home',
    steps: (s) => [
      {
        type: 'say',
        text: `Home with ${persona.kid}.${s.breadcrumb ? ' Work is saved.' : ''} I'll stay quiet until 19:30 unless something is urgent.`,
      },
    ],
  },
  {
    id: 'bedtime',
    at: at('19:30'),
    needs: 'bedtime',
    steps: () => [
      {
        type: 'card',
        urgent: true,
        about: 'dayEnd',
        text: `Bedtime routine for ${persona.kid}. Lights out at 20:30.`,
        card: {
          kind: 'checklist',
          id: 'bedtime',
          title: 'Bedtime routine',
          due: at('20:30'),
          status: 'open',
          items: [
            { id: 'bath', label: 'Bath', done: false },
            { id: 'pyjamas', label: 'Pyjamas', done: false },
            { id: 'teeth', label: 'Teeth', done: false },
            { id: 'clothes', label: "Lay out tomorrow's clothes", done: false },
            { id: 'story', label: 'Story, 15 min', done: false },
            { id: 'lights', label: 'Lights out', done: false },
          ],
        },
      },
    ],
  },
  {
    id: 'shutdown',
    at: shutdownOf,
    // Closed early by "close the day": nothing more to show.
    steps: (s) => (s.messages.some((m) => m.card?.kind === 'wins') ? [] : closeSteps(s)),
  },
  { id: 'quiet', at: (s) => shutdownOf(s) + 30, steps: (s) => [{ type: 'say', text: `Quiet hours until ${hhmm(nextWake(s))}. Good night.` }] },
]

/** Scenes crossed when the clock moves from `from` to `to`. */
export const due = (s: State, from: Minute, to: Minute): Scene[] =>
  scenes.filter((e) => playable(e, s) && !s.fired.includes(e.id) && sceneAt(e, s) > from && sceneAt(e, s) <= to)

/** Jumping in time: skip old scenes, replay only the ones in the current block. */
export const catchUp = (s: State, to: Minute): { skip: string[]; play: Scene[] } => {
  const block = currentBlock({ ...s, now: to })
  const from = block?.start ?? to
  const past = scenes.filter((e) => playable(e, s) && !s.fired.includes(e.id) && sceneAt(e, s) <= to)
  return {
    skip: past.filter((e) => sceneAt(e, s) < from).map((e) => e.id),
    play: past.filter((e) => sceneAt(e, s) >= from),
  }
}

export type Rule = { key: string; steps: Step[] }

export const focusKey = (s: State) => `focus:${s.focus?.blockId}:${s.focus?.startedAt}`

/** Closing a focus block: say how long, release what waited, ask for a body break. */
export const focusSummary = (s: State): Step[] => {
  if (!s.focus) return []
  const b = s.blocks.find((x) => x.id === s.focus!.blockId)
  const n = heldCount(s)
  const spent = Math.min(s.now, s.focus.endsAt) - s.focus.startedAt
  return [
    {
      type: 'say',
      urgent: true,
      about: 'breaks',
      text: `Block done: ${duration(spent)} on ${b?.title ?? 'focus'}. ${
        n ? `${n} ${n === 1 ? 'message' : 'messages'} waited, here they are.` : 'Nothing waited.'
      }`,
    },
    { type: 'do', action: { type: 'focusEnd' } },
    ...(spent >= 15 && b ? [{ type: 'do' as const, action: { type: 'win' as const, text: `${b.title} · ${duration(spent)}` } }] : []),
    ...breakSteps(s, b?.id),
  ]
}

/** The body break after focus, as a card you can Do or Skip. A line when a card would pile up. */
const breakSteps = (s: State, block?: string): Step[] => {
  const card = nudgeSteps(s, 'break', { block })
  return card.length ? card : [{ type: 'say', text: 'Stand up for 5 min. Drink water.' }]
}

/** Rules that follow the state, not the script: focus ends, reminders. `key` lets the runner fire each once. */
export const rules = (s: State): Rule[] => {
  const out: Rule[] = []
  // A pause until a time (T39): the day's cards wait. A block you started still ends, and a
  // reminder you set still comes, in Hasu (no notice while paused).
  const paused = pausedNow(s)
  if (!paused && openDue(s)) out.push({ key: 'open', steps: openSteps(s) })
  if (s.focus && s.now >= s.focus.endsAt) out.push({ key: focusKey(s), steps: focusSummary(s) })
  if (!paused) {
    for (const r of checksDue(s)) out.push({ key: `relief:${r.id}`, steps: checkSteps(s, r) })
    out.push(...signalRules(s), ...activityRules(s))
  }
  for (const r of s.reminders) {
    // Once, 1 h before a time you set at least 2 h ahead, while it is still open. Never a "missed" line.
    if (!r.done && !r.ahead && r.set !== undefined && r.at - r.set >= 120 && s.now >= r.at - 60 && r.at - s.now >= LEAD_MIN)
      out.push({
        key: `ahead:${r.id}`,
        steps: [
          { type: 'do', action: { type: 'aheadSaid', id: r.id } },
          { type: 'say', text: `In ${duration(r.at - s.now)}, at ${hhmm(r.at)}: ${r.text}.` },
        ],
      })
    if (!r.done && s.now >= r.at)
      out.push({
        key: `reminder:${r.id}`,
        steps: [
          { type: 'do', action: { type: 'reminded', id: r.id } },
          {
            type: 'say',
            urgent: true,
            text:
              s.now - r.at > 5
                ? `Reminder for ${hhmm(r.at)}, late: ${s.real ? 'Hasu was closed' : 'the clock jumped'}: ${r.text}.`
                : `Reminder: ${r.text}.`,
          },
        ],
      })
  }
  return out
}
