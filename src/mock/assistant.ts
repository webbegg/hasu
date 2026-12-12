import { currentBlock, findCard, nextBlock, openCards, pausedNow } from '../domain/selectors'
import { duration, hhmm } from '../domain/time'
import { pauseUntil, resumedLine, trackingAfter } from '../domain/pause'
import type { Action, CardAction, Minute, State, Step } from '../domain/types'
import { loggedLine, parseHabit, SLEEP_WORDS } from '../domain/habits'
import { reduce } from '../domain/machine'
import { closeSteps, openedLine, openRitual } from '../domain/rituals'
import { feelingOf, measureOf, patternLine } from '../domain/relief'
import { closeInsightSteps, keptOne, learnedLine } from '../domain/insights'
import { answerCard } from '../brain/answer'
import { activityLine, type Category } from '../domain/activity'

const KIND_WORDS: Record<string, Category> = {
  code: 'code',
  writing: 'write',
  design: 'design',
  reading: 'read',
  messages: 'talk',
  calls: 'meet',
  'the browser': 'browse',
  browser: 'browse',
  other: 'other',
  private: 'private',
}
import { habitTotals } from '../domain/habits'
import { actionOf, loggedSignal, nudgeSteps } from '../domain/signals'
import { caughtSteps, ideaOf, notesFor, recallSteps, refile, refiledLine, rememberSteps, topicsLine } from '../domain/ideas'

/**
 * The mock brain. A real backend replaces this with the same contract:
 * text in, steps out. Steps are the only thing the UI understands.
 */

let n = 0
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(n++).toString(36)}`

const parseTime = (t: string): Minute | null => {
  const m = t.match(/^(\d{1,2})[:.](\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? h * 60 + min : null
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** The one next thing, small enough to start in 10 seconds. */
export const smallestStep = (s: State): string => {
  const card = openCards(s)[0]
  if (card) {
    switch (card.kind) {
      case 'checklist':
        return `${card.items.find((i) => !i.done)?.label ?? card.title}.`
      case 'approval':
        return `Read the reply to ${card.to.split(' · ')[0]}. Then tap ${card.verb} or Cancel.`
      case 'transition':
        return 'Tap Save. Then close the laptop.'
      case 'plan':
        return "Read Today's 3 and tap Accept."
      case 'choice':
        return `Pick one: ${card.options.map((o) => o.label).join(' or ')}.`
      case 'wins':
        return card.easy ? 'Tap one word for today. That closes it.' : 'Read what you did today. Then close the day.'
      case 'open':
        return 'Tap one chip, or Skip.'
      case 'check':
        return 'Tap Better, Same or Worse. Or Skip.'
      case 'insight':
        return 'Tap Keep or Drop. Or leave it.'
      case 'nudge':
        return card.status === 'asked' ? 'Tap Yes or Not really.' : `${actionOf(card.action)?.label ?? 'It'}. Or Skip.`
      case 'brief':
      case 'ideas':
        break
    }
  }
  const b = currentBlock(s)
  switch (b?.kind) {
    case 'focus':
      return s.breadcrumb ? `Open this: ${s.breadcrumb}` : `Open ${b.title} and read only the first line.`
    case 'break':
    case 'home':
      return 'Stand up. Drink a glass of water.'
    case 'transition':
      return 'Put your shoes on.'
    case 'quiet':
      return 'Put the phone down. Sleep.'
    default:
      return 'Breathe out slowly, twice. Then pick one small thing.'
  }
}

/** Convention: parked thoughts come back once, at shutdown. */
const nextPause = (s: State): string => {
  const p = s.blocks.find((b) => b.kind === 'shutdown')
  return p && p.start > s.now ? `${hhmm(p.start)}, when you close the day` : 'tomorrow at 07:15'
}

/** What Hasu does after you touch a card. `s` is the state after the touch. */
export const react = (cardId: string, a: CardAction, s: State): Step[] => {
  const card = findCard(s, cardId)
  if (!card) return []
  if (card.kind === 'approval' && a.type === 'approve')
    return [
      { type: 'think', activity: `Sending to ${card.to.split(' · ')[1] ?? card.service}`, ms: 1100 },
      { type: 'do', action: { type: 'card', cardId, action: { type: 'sent' } } },
    ]
  if (card.kind === 'memory' && a.type === 'forget') {
    const row = card.items.find((i) => i.id === a.itemId && i.source === a.source)
    if (!row?.forgotten) return []
    // Never the text again: a new line would keep what you asked to forget.
    return [{ type: 'say', text: row.source === 'idea' ? "Forgotten. It is gone from Hasu's memory." : 'Forgotten. I will not bring it up or propose it again.' }]
  }
  if (card.kind === 'plan' && a.type === 'accept') {
    const first = s.blocks.find((b) => b.kind === 'focus' && b.end > s.now)
    return first ? [{ type: 'say', text: `Locked. ${first.title} starts at ${hhmm(first.start)}.` }] : []
  }
  if (card.kind === 'transition' && a.type === 'save') return [{ type: 'say', text: "Saved. I'll show it when you're back at your desk." }]
  if (card.kind === 'wins' && card.status === 'closed' && (a.type === 'close' || a.type === 'pick')) {
    // One pattern, after a full Close. The one-question Close asks nothing more.
    const propose = card.easy ? [] : closeInsightSteps(s)
    return propose.length ? propose : [{ type: 'say', text: 'Day closed. See you tomorrow.' }]
  }
  if (card.kind === 'insight' && card.stale && card.status === 'kept') return [{ type: 'say', text: 'Kept. I will not bring it up until it shows in your days again. See you tomorrow.' }]
  if (card.kind === 'insight' && card.stale && card.status === 'rejected') return [{ type: 'say', text: 'Dropped. See you tomorrow.' }]
  if (card.kind === 'insight' && card.status === 'kept') return [{ type: 'say', text: "Kept. I'll bring it up on days it applies. See you tomorrow." }]
  if (card.kind === 'insight' && card.status === 'rejected') return [{ type: 'say', text: "Dropped. I won't propose it again. See you tomorrow." }]
  if (card.kind === 'open' && card.status === 'done' && (a.type === 'pick' || a.type === 'skip')) return [{ type: 'say', text: openedLine(s) }]
  if (card.kind === 'check' && card.status === 'done') {
    const r = s.reliefs.find((x) => x.id === card.reliefId)
    if (!r) return []
    const again = (): Step[] => {
      const id = uid('r')
      return [
        { type: 'do', action: { type: 'relief', id } },
        { type: 'do', action: { type: 'feel', feeling: r.feeling, id } },
      ]
    }
    // What came before, once it is a pattern: said after you answer, while it is fresh.
    const pattern = r.causes?.length ? patternLine(s, r.feeling) : undefined
    const saved = pattern ? `Saved. ${pattern}` : 'Saved.'
    switch (card.result) {
      case 'better': {
        const back = s.today.one ?? currentBlock(s)?.title
        return [{ type: 'say', text: back ? `${saved} Back to ${back}.` : saved }]
      }
      case 'same':
        return [{ type: 'say', text: `${pattern ? `${pattern} ` : ''}One more try, something different.` }, ...again()]
      case 'worse':
        return [{ type: 'say', text: `Stopped. I won't offer ${measureOf(r.chosen ?? '')?.what ?? 'it'} for this again today.` }, ...again()]
      case 'skipped':
        return []
      default:
        // "Just log it": only the why was asked.
        return [{ type: 'say', text: saved }]
    }
  }
  return []
}

/**
 * Conventions that never wait on a model: sound switches and "too much".
 * Any brain answers these the same way, at once.
 */
export const conventions = (raw: string, s: State): Step[] | null => {
  const lower = raw.trim().toLowerCase()
  const stopped = raw.trim().match(/^stopped:\s*(.+)$/is)
  if (stopped) {
    const text = stopped[1].trim()
    return [{ type: 'do', action: { type: 'breadcrumb', text } }, { type: 'say', text: "Saved. I'll show it when you're back at your desk." }]
  }
  const habit = parseHabit(raw)
  if (habit && 'sleep' in habit) {
    return [{ type: 'do', action: { type: 'today', patch: { sleep: habit.sleep } } }, { type: 'say', text: `Noted: ${SLEEP_WORDS[habit.sleep]}.` }]
  }
  if (habit) {
    const log = { id: uid('h'), at: s.now, ...habit }
    const action: Action = { type: 'habit', log }
    const after = reduce(s, action)
    // A kept insight, said once: when today's coffee reaches 3.
    const coffee = keptOne(s, 'coffee-sleep')
    const crossed = log.habit === 'coffee' && (habitTotals(s).coffee ?? 0) < 3 && (habitTotals(after).coffee ?? 0) >= 3
    const line = loggedLine(after, log) + (coffee && crossed ? ` You kept this: ${coffee.short}.` : '')
    const signal = loggedSignal(s, after, log.habit)
    const nudge = signal ? nudgeSteps(after, signal) : []
    // With a card to follow, "noticing it is enough" would contradict it.
    const said = nudge.length && log.habit === 'overthink' ? 'Overthinking noted.' : line
    return [{ type: 'do', action }, { type: 'say', text: said }, ...nudge]
  }
  if (/^(mute|sounds? off|no sounds?|silence)\.?$/.test(lower)) {
    return [{ type: 'do', action: { type: 'sound', on: false } }, { type: 'say', text: 'Sounds off. Say "sounds on" to bring them back.' }]
  }
  if (/^(unmute|sounds? on)\.?$/.test(lower)) {
    return [{ type: 'do', action: { type: 'sound', on: true } }, { type: 'say', text: 'Sounds on. Only for things you do.' }]
  }

  // Activity tracking: pause, resume, what it saw, and your rules for apps.
  const clean = lower.replace(/[.?]+$/, '')
  if (/^(pause|stop) (tracking|watching)$/.test(clean))
    return [
      { type: 'do', action: { type: 'activity', events: [{ t: 'pause', at: s.now }] } },
      { type: 'say', text: 'Tracking paused. Nothing is recorded until you say "resume tracking".' },
    ]
  // One pause until a time (T39): notices, tracking and the day's cards together.
  const until = pauseUntil(clean, s.now)
  if (until !== null) {
    if (typeof until === 'string') return [{ type: 'say', text: until }]
    return [
      { type: 'do', action: { type: 'pauseAll', until } },
      { type: 'say', text: `Paused until ${hhmm(until)}. No notices, no tracking, and the day's cards wait. Say "resume" to start sooner.` },
    ]
  }
  if (/^resume(?: everything| all)?$/.test(clean)) {
    if (!pausedNow(s)) return [{ type: 'say', text: 'Nothing is paused.' }]
    return [{ type: 'do', action: { type: 'resumeAll' } }, { type: 'say', text: resumedLine(trackingAfter(s.pause, s)) }]
  }
  if (/^(resume|start) tracking$/.test(clean))
    return [
      { type: 'do', action: { type: 'activity', events: [{ t: 'resume', at: s.now }] } },
      { type: 'say', text: 'Tracking on. Only the app in front and when you are away. No window titles.' },
    ]
  if (/^(where did my time go|what did i do today|my time today)$/.test(clean)) return [{ type: 'say', text: activityLine(s) ?? 'Nothing tracked today yet.' }]
  const rule = raw.trim().replace(/[.]+$/, '').match(/^(?:count (.+?) as|(.+?) is) (code|writing|design|reading|messages|calls|the browser|browser|other|private)$/i)
  // Not "this is code" or "today is other": an app name only.
  if (rule && !/^(it|this|that|today|tomorrow|the .+)$/i.test((rule[1] ?? rule[2]).trim()) && (rule[1] ?? rule[2]).length <= 30) {
    const app = (rule[1] ?? rule[2]).trim()
    const kind = KIND_WORDS[rule[3].toLowerCase()]
    return [
      { type: 'do', action: { type: 'appKind', app, kind } },
      { type: 'say', text: kind === 'private' ? `From now on, ${app} is private: counted, never named.` : `From now on, ${app} counts as ${rule[3].toLowerCase()}.` },
    ]
  }

  // Where you are in the day: read from the plan, the same for every brain (a reply chip, T38).
  if (/^(what('?s| is) (next|now)|where (am i|was i))$/.test(clean)) {
    const b = currentBlock(s)
    const nx = nextBlock(s)
    const text = [
      b && `Now: ${b.title}, ${duration(b.end - s.now)} left.`,
      nx && `Next: ${nx.title} at ${hhmm(nx.start)}.`,
      s.breadcrumb && `You were here: ${s.breadcrumb}`,
    ]
      .filter(Boolean)
      .join(' ')
    return [{ type: 'say', text: text || 'Nothing else is planned today.' }]
  }

  if (/^(close|end|shut ?down) (the|my) day$/.test(lower.replace(/[.!]+$/, ''))) {
    const waiting = s.messages.find((m) => m.card?.kind === 'wins')?.card
    if (waiting?.kind === 'wins' && waiting.status === 'open') return [{ type: 'say', text: 'It is waiting in the stream. Read it, then close it.' }]
    if (waiting) return [{ type: 'say', text: 'Today is already closed.' }]
    return closeSteps(s)
  }

  // Ideas: catch, move, recall. No model needed, so every brain does these the same way.
  const moveTo = raw.trim().match(/^(?:file|move|put) (?:it|that|this) (?:under|to|in|into) (.+?)\.?$/i) ?? raw.trim().match(/^(?:it|that|this) goes (?:under|in|to) (.+?)\.?$/i)
  if (moveTo) {
    const last = s.ideas.filter((i) => !i.mock).at(-1)
    if (!last) return [{ type: 'say', text: 'There is nothing to move yet.' }]
    return [{ type: 'do', action: { type: 'refile', ideaId: last.id, topic: moveTo[1] } }, { type: 'say', text: refiledLine(refile(s, last.id, moveTo[1])) }]
  }
  const recall = raw.trim().match(/^(?:what do i have|what have i got|anything|show me (?:my )?(?:ideas|notes)?) ?(?:on|about|for) (.+)$/i)
  if (recall) return recallSteps(s, recall[1], uid('ideas'))
  const remember = raw.trim().match(/^what do you (?:remember|know) (?:about|on)\b(.*)$/i)
  if (remember) return rememberSteps(s, remember[1], uid('mem'))
  if (/^(?:what have you learn(?:ed|t)|what did you learn|my insights|insights)\??$/.test(lower)) return [{ type: 'say', text: learnedLine(s) }]
  if (/^(?:my topics|topics|what topics( do i have)?)\??$/.test(lower)) return [{ type: 'say', text: topicsLine(s) }]
  // An open question answered with an answer card, the way the model would (src/brain/answer.ts).
  if (/^plan (?:my )?saturday(?: with nico)?\??$/.test(lower)) {
    const card = answerCard(
      {
        title: 'Saturday with Nico',
        rows: [
          { text: 'Park, before it is busy', meta: '10:00' },
          { text: 'Lunch at home', meta: '13:00' },
          { text: 'Quiet time, Lego', meta: '14:00' },
          { text: 'Walk to the bakery', meta: '17:00' },
        ],
        note: 'The day after a walk, your energy was good on 11 of 11 days.',
        chips: ['Looks good', 'Swap the park', 'Less in it'],
      },
      uid('a'),
    )
    return [{ type: 'say', text: 'Four things, with space between them.' }, ...(card ? [{ type: 'card' as const, card }] : [])]
  }
  if (lower === 'looks good') return [{ type: 'say', text: 'Saturday is noted. Hasu will show it on Saturday at 08:00.' }]
  if (lower === 'swap the park') return [{ type: 'say', text: 'The library at 10:00 instead. It is quiet until 11:00.' }]
  if (lower === 'less in it') return [{ type: 'say', text: 'Park at 10:00 and the walk at 17:00. Nothing else.' }]
  if (/https?:\/\//i.test(raw) || /^idea:/i.test(raw.trim())) return caughtSteps(s, raw.trim(), uid('i'))

  const feeling = feelingOf(lower)
  if (feeling) {
    const ritual = openRitual(s)
    if (feeling === 'ask' && ritual && !ritual.easy)
      return [
        { type: 'do', action: { type: 'card', cardId: ritual.id, action: { type: 'easy' } } },
        { type: 'say', text: 'OK. One question only. Say "too much" again for help with the rest.' },
      ]
    const id = uid('r')
    const open: Step = { type: 'do', action: { type: 'relief', id } }
    return feeling === 'ask' ? [open] : [open, { type: 'do', action: { type: 'feel', feeling, id } }]
  }

  // While Open asks for the one thing, a short line you type is the answer.
  const ritual = openRitual(s)
  if (ritual?.kind === 'open' && ritual.step === 'one' && raw.trim().length <= 80 && !/\?$|^remind me|^move /i.test(raw.trim())) {
    const action: Action = { type: 'card', cardId: ritual.id, action: { type: 'pick', value: raw.trim().replace(/[.!]+$/, '') } }
    return [{ type: 'do', action }, { type: 'say', text: openedLine(reduce(s, action)) }]
  }
  return null
}

export const reply = (raw: string, s: State): Step[] => {
  const text = raw.trim()
  const lower = text.toLowerCase()
  const fixed = conventions(text, s)
  if (fixed) return fixed

  const remind = text.match(/remind me(?: to)? (.+?) at (\d{1,2}[:.]\d{2})\s*$/i)
  if (remind) {
    const when = parseTime(remind[2])
    if (when === null) return [{ type: 'say', text: `I didn't understand the time "${remind[2]}". Use HH:MM, like 15:30.` }]
    const what = capital(remind[1])
    return [
      { type: 'do', action: { type: 'remind', reminder: { id: uid('r'), text: what, at: when, done: false, set: s.now } } },
      { type: 'say', text: `Done. At ${hhmm(when)} I'll remind you: ${what.toLowerCase()}.` },
    ]
  }

  const move = lower.match(/move (pickup|sync|lunch|bedtime) to (\d{1,2}[:.]\d{2})/)
  if (move) {
    const when = parseTime(move[2])
    const block = s.blocks.find((b) => b.id === move[1] || b.title.toLowerCase().startsWith(move[1]))
    if (!block || when === null) return [{ type: 'say', text: "I couldn't find that in today's plan." }]
    const prev = s.blocks[s.blocks.indexOf(block) - 1]
    return [
      { type: 'think', activity: 'Updating your day', ms: 700 },
      { type: 'do', action: { type: 'moveBlock', id: block.id, start: when } },
      {
        type: 'say',
        text: `${block.title} moved to ${hhmm(when)}.${prev ? ` ${prev.title} now ends at ${hhmm(when)}.` : ''} Warnings move with it.`,
      },
    ]
  }

  if (/^(start )?focus$/.test(lower)) {
    const b = currentBlock(s)
    if (b?.kind !== 'focus') return [{ type: 'say', text: `There's no focus block now. The next one starts at ${hhmm(s.blocks.find((x) => x.kind === 'focus' && x.start > s.now)?.start ?? 0)}.` }]
    return [{ type: 'do', action: { type: 'focusStart', blockId: b.id } }]
  }

  if (/^(done|finished|i did it)\b/.test(lower)) {
    const b = currentBlock(s)
    return [{ type: 'do', action: { type: 'win', text: b?.title ?? 'Something hard' } }, { type: 'say', text: `Noted as done: ${b?.title ?? 'that'}.` }]
  }

  // Memory as context: a question your notes can answer is answered from them, not parked.
  const notes = notesFor(s, text)
  if (notes && /\?$|^(how|what|which|should|can|could|where|why|when|is|are|do|does|did|any)\b/i.test(text)) {
    const top = notes.items[0]
    return [{ type: 'say', text: `The closest in your notes: "${top.text}", ${top.when.toLowerCase()}.`, notes }]
  }

  // A thought that fits a topic is also filed there, so it is not lost after shutdown.
  const { idea, matched } = ideaOf(s, text, uid('i'))
  if (matched)
    return [
      { type: 'do', action: { type: 'park', id: uid('p'), text, idea: idea.id } },
      { type: 'do', action: { type: 'idea', idea } },
      { type: 'say', text: `Parked, under ${s.topics.find((t) => t.id === idea.topic)?.name}. It comes back at ${nextPause(s)}.`, ...(notes ? { notes } : {}) },
    ]
  return [
    { type: 'do', action: { type: 'park', id: uid('p'), text } },
    { type: 'say', text: `Parked: "${text}". It comes back at ${nextPause(s)}.` },
  ]
}
