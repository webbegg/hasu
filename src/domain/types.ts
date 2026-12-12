import type { Activity, ActivityEvent, Category, FocusRate } from './activity'

/** Minutes since midnight on the simulated day. */
export type Minute = number

export type Tone = 'done' | 'next' | 'risk' | 'calm'

export type BlockKind =
  | 'routine'
  | 'transition'
  | 'focus'
  | 'shallow'
  | 'meeting'
  | 'break'
  | 'home'
  | 'shutdown'
  | 'quiet'

export type Block = {
  id: string
  kind: BlockKind
  title: string
  start: Minute
  end: Minute
  /** One literal line under the title. */
  hint?: string
}

export type ChecklistItem = { id: string; label: string; done: boolean }
export type PlanItem = { id: string; label: string; detail: string; alternates?: { label: string; detail: string }[] }

/**
 * A habit at Close: pre-filled from the day, one tap to change.
 * `count` is set for counted habits (coffee, water): tap adds one, minus removes one.
 * Minutes habits have no count: they stay a toggle, with the minutes in `detail`.
 */
export type HabitChip = { id: string; label: string; detail?: string; on: boolean; count?: number }

/** The questions of Open the day, in order. `yesterday-*` only when yesterday was not closed. */
export type OpenStep = 'yesterday' | 'yesterday-mood' | 'sleep' | 'energy' | 'one'

export type Card =
  | {
      kind: 'open'
      id: string
      /** Yesterday, when it was left open. */
      prev?: { weekday: string }
      step: OpenStep
      /** Suggestions for the one thing. */
      ones: string[]
      sleep?: Scale
      energy?: Scale
      one?: string
      /** Yesterday closed from here. */
      prevMood?: Scale
      /** Overwhelmed: one question only. */
      easy?: boolean
      status: 'open' | 'done'
    }
  | { kind: 'checklist'; id: string; title: string; due: Minute; items: ChecklistItem[]; status: 'open' | 'done' | 'lapsed' }
  | { kind: 'plan'; id: string; title: string; items: PlanItem[]; status: 'open' | 'accepted' }
  | {
      kind: 'approval'
      id: string
      service: 'slack' | 'github' | 'mail'
      verb: string
      title: string
      to: string
      body: string
      status: 'open' | 'sending' | 'sent' | 'cancelled'
    }
  | { kind: 'choice'; id: string; question: string; options: { id: string; label: string }[]; chosen?: string }
  | {
      kind: 'transition'
      id: string
      title: string
      at: Minute
      breadcrumb: string
      status: 'open' | 'saved' | 'skipped'
    }
  | { kind: 'brief'; id: string; title: string; at: Minute; points: { tone: Tone; text: string }[]; status: 'open' | 'read' }
  | {
      /** Close the day. */
      kind: 'wins'
      id: string
      wins: string[]
      parked: string[]
      tomorrow: string
      habits: HabitChip[]
      /** Today's one thing, from Open, and whether it happened. */
      one?: string
      oneDone?: boolean
      /** Overwhelmed: one question only. */
      easy?: boolean
      mood?: Scale
      /** Too much today, in one line: "2 times. Helped: 10-minute walk." */
      relief?: string
      /** Ideas caught today: "2 ideas: Design tokens, Nico." */
      ideas?: string
      /** At the computer today, as totals: "At the computer 5 h. Code 2 h, …". */
      activity?: string
      status: 'open' | 'closed'
    }
  | {
      /** Too much: did it help? Then: what came before? One tap each. */
      kind: 'check'
      id: string
      reliefId: string
      /** "the 10-minute walk". None for "just log it": only the why is asked. */
      what?: string
      step: 'result' | 'why'
      result?: Result
      /** Cause ids to show, at most 6. What Hasu saw comes first. */
      options: string[]
      /** Already picked: what Hasu saw. After saving: what you chose. */
      picked: string[]
      status: 'open' | 'done'
    }

  | {
      /** Ideas, shown back: related ones after a catch, or a topic you asked for. Nothing to answer. */
      kind: 'ideas'
      id: string
      title: string
      items: IdeaItem[]
      /** How many more there are than shown. */
      more: number
    }

  | {
      /**
       * What Hasu remembers about something you asked (T38): the exact notes and kept patterns,
       * each with Forget. A forgotten row keeps no text. Nothing to answer: never an open loop.
       */
      kind: 'memory'
      id: string
      title: string
      items: MemoryItem[]
      /** How many more notes there are than shown. */
      more: number
    }

  | {
      /** At Close: one pattern from your days, with its day counts. Keep or Drop. */
      kind: 'insight'
      id: string
      patternId: string
      text: string
      short: string
      status: 'open' | 'kept' | 'rejected'
      /** A kept insight the journal no longer shows, offered once at Close (S20). */
      stale?: true
    }

  | {
      /** A signal Hasu noticed, and one action for it. Do or Skip. After Do: did it help? */
      kind: 'nudge'
      id: string
      signal: Signal
      /** An action id from signals.ts. */
      action: string
      why: string
      /** "Helped you 3 of 4 times." */
      evidence?: string
      /** muted: you said Not useful; this kind waits until `State.muted` says (T37). */
      status: 'open' | 'asked' | 'done' | 'skipped' | 'muted'
      helped?: boolean
      /** Muted: the date this kind may come again. */
      until?: string
      /** After 3 of this kind let go in a row: asked once whether to pause it (S21); `no`, you said No. */
      pause?: 'ask' | 'no'
    }

  | {
      /** A small card the model composed: rows, one fact line, chips. A chip tap is your next message. */
      kind: 'answer'
      id: string
      title?: string
      rows: { text: string; meta?: string }[]
      note?: string
      chips: string[]
      status: 'open' | 'done'
      /** What you tapped. */
      picked?: string
    }

/** One row of a memory card: a note (an idea) or a kept pattern (an insight). */
export type MemoryItem = { id: string; source: 'idea' | 'insight'; text: string; when?: string; forgotten?: true }

/** What Hasu notices on its own: a break after focus, skipped breaks, work past 18:00, a slipped block, the 3rd coffee, overthinking. */
export type Signal = 'break' | 'breaks' | 'late' | 'stuck' | 'coffee' | 'overthink' | 'hyperfocus' | 'drift'

/** A pattern in the journal. `text` has the evidence as day counts. `short` is how Hasu says it later. */
export type Pattern = { id: string; text: string; short: string; strength: number; days: number }

export type IdeaKind = 'link' | 'video' | 'thought'

/** One caught thing: a link, a video or a thought, filed under a topic. */
export type Idea = {
  id: string
  /** The day it was caught, YYYY-MM-DD. */
  date: string
  text: string
  url?: string
  kind: IdeaKind
  /** A topic id. */
  topic: string
  /** Made-up memory, not something you caught. */
  mock?: true
}

/** A group of ideas. `words` are what Hasu matches new ideas against, and it learns more when you move one. */
export type Topic = { id: string; name: string; words: string[] }

/** An idea as a card row: `when` is already written for the day it was shown. */
export type IdeaItem = Pick<Idea, 'id' | 'text' | 'url' | 'kind' | 'date'> & { when: string }

export type Message = {
  id: string
  at: Minute
  from: 'you' | 'hasu'
  text?: string
  card?: Card
  /** Typing in progress. */
  streaming?: boolean
  /** Sent by you while Hasu was busy. */
  queued?: boolean
  /** Held back by the focus shield. */
  held?: boolean
  /** Breaks through the focus shield (transitions, kid). */
  urgent?: boolean
  /** Which kind of notice an urgent one is (T39). */
  about?: NoticeKind
  /** What Hasu drew on from memory for this answer. Shown as one quiet line you can open. */
  notes?: Notes
  /** One quiet line under the text, e.g. that Hasu's rules answered because Claude did not (T37). */
  aside?: string
  /** You let the card go (swipe left), at this minute. Undo clears it. */
  dismissed?: Minute
  /** You chose Later (swipe right): back at `until`. At most LATER_MAX times. */
  later?: { until: Minute; times: number }
  /** Urgent, and already handled as a notice (T31): answered, sent back, or seen in the panel. */
  noticed?: boolean
  /** Where a card came from: "Hasu" or a service (T41). Set by Hasu's rules when posted, never by the model. */
  source?: string
  /** One quiet line on why now, under a card's header (T41). Set by Hasu's rules when posted. */
  why?: string
  /** The minute it leaves the home (know) or passes (do) (T41). Set by Hasu's rules when posted and when released. */
  expires?: Minute
  /** It answers something you said or tapped: never held in focus, and a know item never expires (T41). */
  reply?: true
  /** It waited in focus and came at the block's end: it stays behind the "Block done" line (T41). */
  released?: true
  /** Your message replies about this card (its id) (T42, S7). It settles nothing. */
  regarding?: string
  /** The minute a held message reached you, at its release (S2). Unset when it was never held. */
  shown?: Minute
  /** A do card whose time went by while it waited (T41): it no longer waits, with no blame. */
  passed?: Minute
}

/** Ideas from memory behind an answer. `label` is the quiet line: "From your notes: 3 items in Design tokens". */
export type Notes = { label: string; topics: string[]; items: IdeaItem[] }

/** 1 low, 2 OK, 3 good. */
export type Scale = 1 | 2 | 3

/** One thing you did (or noticed). `amount` is a count, or minutes for timed habits. */
export type HabitLog = { id: string; habit: string; at: Minute; amount?: number; label?: string }

/** What the Open and Close rituals collect about today. */
export type Today = { sleep?: Scale; energy?: Scale; one?: string; oneDone?: boolean; mood?: Scale }

export type Prev = { date: string; weekday: string; closed: boolean; mood?: Scale }

/** `idea`: the note it was also filed as, so Forget on that note lets this go too (T38). */
export type Parked = { id: string; text: string; at: Minute; idea?: string }
/** `set`: when you said it. Only a reminder you set gets the line 1 h before (T38). */
export type Reminder = { id: string; text: string; at: Minute; done: boolean; set?: Minute; ahead?: true }

/** The go-through view is the home itself now (T42): no `stack` overlay. */
export type Overlay = 'none' | 'focus'

/** What is happening, in plain words. Situations and states, not emotion names. */
export type Feeling = 'many' | 'start' | 'loop' | 'wound' | 'loud' | 'empty' | 'unsure'

export type Result = 'better' | 'same' | 'worse' | 'skipped'

/** One "Too much" moment: what was happening, what Hasu offered, what you did, whether it helped. */
export type Relief = {
  id: string
  at: Minute
  feeling: Feeling
  block?: BlockKind
  offered: string[]
  /** A countermeasure id, or 'none' for "just log it". */
  chosen?: string
  /** When Hasu asks "did it help?". */
  askAt?: Minute
  result?: Result
  /** Causes Hasu saw in the day when it happened: bad sleep, 3 coffees, a meeting. Never asked. */
  seen?: string[]
  /** Causes you confirmed after. An empty list is an answer: "none of these". */
  causes?: string[]
}

/** The Too much screen. `name`: what is happening. `offer`: one countermeasure. `doing`: a guided one. */
export type ReliefScreen = { id: string; step: 'name' | 'offer' | 'doing' | 'quiet'; more?: boolean }

/**
 * Per "feeling:measure": how often it was done, and how often it helped or made it worse.
 * Per "why:feeling": moments with a known cause. Per "why:feeling:cause": how often that cause came first (in `n`).
 */
export type Learned = Record<string, { n: number; better: number; worse: number }>

export type State = {
  /** Your real day (real clock, saved), or the mock Monday used for testing. */
  real: boolean
  /** 'Monday'. */
  weekday: string
  now: Minute
  blocks: Block[]
  messages: Message[]
  agent: { status: 'idle' | 'working'; activity?: string }
  focus: { blockId: string; startedAt: Minute; endsAt: Minute } | null
  overlay: Overlay
  parked: Parked[]
  reminders: Reminder[]
  breadcrumb: string | null
  wins: string[]
  habits: HabitLog[]
  today: Today
  /** Yesterday, from memory. Null when there is no record. */
  prev: Prev | null
  /** The Too much screen, when open. */
  relief: ReliefScreen | null
  /** Today's Too much moments. */
  reliefs: Relief[]
  /** What helped before, from memory. */
  learned: Learned
  /** Empty, shut down: Hasu holds its messages until you write. */
  hush: boolean
  /** Today, YYYY-MM-DD. */
  date: string
  /** What the journal shows, worked out when the day opens. */
  patterns: Pattern[]
  /** Your choice on each proposed pattern. Memory: it lasts across days. A bare 'kept' is from before S20. */
  insights: Record<string, 'kept' | 'rejected' | KeptInsight>
  /** How many days the journal holds, set with `patterns` (S20). None on the mock day. */
  journalDays?: number
  /** Kinds of signal card you called Not useful, and the date (YYYY-MM-DD) they may come again. Memory (T37). */
  muted?: Partial<Record<Signal, string>>
  /** Kinds of signal card already asked whether to pause them, once ever (S21). Memory, like `muted`. */
  asked?: Partial<Record<Signal, true>>
  /** Per signal, cards let go in a row on past days, from the journal (S21). */
  runs?: Partial<Record<Signal, number>>
  /**
   * One pause until a time (T39): no notices, no tracking, and the day's cards wait. `tracking`:
   * this pause stopped tracking, so it starts it again at the end.
   */
  pause?: { until: Minute; tracking: boolean }
  /** Topics and the ideas filed under them. Memory: they last across days. */
  topics: Topic[]
  ideas: Idea[]
  /** Action sounds. Switched by saying "mute" or "sounds on". */
  sound: boolean
  /** Script event ids already handled. */
  fired: string[]
  /** What you do at the computer today, from the desktop tracker (or the TEST feed). */
  activity: Activity
  /** Deep minutes per planned focus hour, from memory. Only once there are 3 days. */
  focusRate?: FocusRate
  /** From the Settings window (T35). Missing in a day saved before them: the defaults. */
  notices?: Notices
  /** Your day, from the Settings window (T36). A new day is planned from it. Missing: the defaults. */
  plan?: DayPlan
}

/** A habit Close counts. Its id is what chat logs it as ("log cold shower": `cold-shower`). */
export type HabitDef = { id: string; label: string; unit: 'count' | 'min' }

/** Your day, as the plan for each new day uses it (T36). Times are minutes of the day. */
export type DayPlan = {
  /** School and work days, as `Date.getDay()`: 0 is Sunday. */
  workdays: number[]
  /** Quiet hours end, and Open the day is offered. Free days start 30 min later. */
  openAt: Minute
  /** "Shut down the day" starts, and Close the day is offered. */
  closeAt: Minute
  /** At the school gate. */
  pickup: Minute
  /** The habits Close counts. */
  habits: HabitDef[]
}

/** The notice settings, as the panel uses them (T35). */
export type Notices = {
  /** Urgent cards and lines come as a notice while Hasu is closed. Off, they wait in Hasu. */
  on: boolean
  /** Minutes at the computer with no break before Hasu asks you to stand. */
  breakAfter: number
  /** When work ends, as a minute of the day: focus still on after it is named. */
  workEnd: number
  /** The kinds that never come as a notice (T39). Missing: none. */
  off?: NoticeKind[]
}

/**
 * What an urgent card or line is about, so its kind of notice can be off (T39): time to leave
 * (school, pickup, a meeting soon), breaks (lunch, a block done, a long stretch, focus going to
 * messages), the end of the day (focus after work ends, bedtime). None: a reminder you set, which
 * always comes.
 */
export type NoticeKind = 'leave' | 'breaks' | 'dayEnd'

/**
 * A kept insight as stored since S20: what it said, the day you kept it (`on`), and the day it was
 * offered again because the journal no longer showed it (`stale`).
 */
export type KeptInsight = { status: 'kept'; short: string; text: string; on: string; stale?: string }

export type CardAction =
  | { type: 'toggle'; itemId: string }
  /** A counted habit at Close: one more, or one less. */
  | { type: 'more'; itemId: string }
  | { type: 'less'; itemId: string }
  | { type: 'accept' }
  | { type: 'swap'; itemId: string }
  | { type: 'approve' }
  | { type: 'sent' }
  | { type: 'cancel' }
  | { type: 'choose'; optionId: string }
  | { type: 'save' }
  | { type: 'skip' }
  | { type: 'read' }
  | { type: 'close' }
  /** A chip on a ritual card: the answer to the current question. */
  | { type: 'pick'; value: string }
  /** Too much: the ritual shrinks to one question. */
  | { type: 'easy' }
  /** Too much: what came before. An empty list is "none of these". */
  | { type: 'causes'; values: string[] }
  /** A chip on an answer card: its words, sent as your next message. */
  | { type: 'tap'; label: string }
  /** Not useful: no card of this kind for a while (T37). */
  | { type: 'mute' }
  /** Forget one row of a memory card: the note is deleted, the kept pattern is dropped (T38). */
  | { type: 'forget'; itemId: string; source: MemoryItem['source'] }

export type Action =
  | { type: 'tick'; now: Minute }
  | { type: 'post'; message: Message }
  | { type: 'stream'; id: string; text: string; done?: boolean }
  | { type: 'agent'; status: 'idle' | 'working'; activity?: string }
  /** `regarding`: the card you reply about (T42, S7). */
  | { type: 'send'; id: string; text: string; regarding?: string }
  /** Your message's answer starts: its Queued tag goes. Without an id, every one goes. */
  | { type: 'unqueue'; id?: string }
  | { type: 'card'; cardId: string; action: CardAction }
  | { type: 'focusStart'; blockId: string }
  | { type: 'focusEnd' }
  | { type: 'park'; id: string; text: string; idea?: string }
  /** You let a parked thought go (T37). */
  | { type: 'unpark'; id: string }
  | { type: 'overlay'; overlay: Overlay }
  | { type: 'dismiss'; cardId: string }
  | { type: 'undismiss'; cardId: string }
  | { type: 'later'; cardId: string; until: Minute }
  | { type: 'fired'; ids: string[] }
  | { type: 'noticed'; id: string }
  | { type: 'moveBlock'; id: string; start: Minute }
  | { type: 'remind'; reminder: Reminder }
  | { type: 'reminded'; id: string }
  /** The line 1 h before was said, so it is never said again, even after a restart (T38). */
  | { type: 'aheadSaid'; id: string }
  | { type: 'win'; text: string }
  | { type: 'sound'; on: boolean }
  | { type: 'notices'; notices: Notices }
  | { type: 'pauseAll'; until: Minute }
  | { type: 'resumeAll' }
  | { type: 'plan'; plan: DayPlan }
  | { type: 'breadcrumb'; text: string }
  | { type: 'habit'; log: HabitLog }
  | { type: 'unhabit'; habit: string }
  /** The stale offer for a kept insight was posted: it is never made again (S20). */
  | { type: 'insightStale'; patternId: string }
  /** The pause question for this kind of signal card was posted: it is never asked again (S21). */
  | { type: 'askedPause'; signal: Signal }
  | { type: 'today'; patch: Today }
  | { type: 'prev'; patch: Partial<Prev> }
  /** Too much: open the screen. */
  | { type: 'relief'; id: string }
  /** Name what is happening. Opens the screen with `id` when it is not open. */
  | { type: 'feel'; feeling: Feeling; id: string }
  | { type: 'reliefMore' }
  | { type: 'reliefChoose'; measure: string }
  /** A guided one ended or was stopped: ask now, or `after` minutes from now. */
  | { type: 'reliefDone'; after?: number }
  | { type: 'reliefLog' }
  | { type: 'reliefClose' }
  /** Catch an idea. */
  | { type: 'idea'; idea: Idea }
  /** Move an idea to a topic by name. A new name creates the topic. Hasu learns the idea's words for it. */
  | { type: 'refile'; ideaId: string; topic: string }
  /** Worry slot: keep the thought, book a time for it. */
  | { type: 'worry'; id: string; text: string }
  | { type: 'reset'; state: State }
  /** From the activity tracker, in order. */
  | { type: 'activity'; events: ActivityEvent[] }
  /** Your rule for an app: what kind of work it is, or private. */
  | { type: 'appKind'; app: string; kind: Category }
  | { type: 'appForget'; app: string }

/** A step the assistant takes. Scripts and replies are lists of steps. */
export type Step =
  | { type: 'think'; activity: string; ms: number }
  /** `text` may be a function, read when the step plays (after earlier `do` steps). */
  | { type: 'say'; text: string | ((s: State) => string); urgent?: boolean; about?: NoticeKind; notes?: Notes; aside?: string; reply?: true }
  | { type: 'card'; card: Card; text?: string; urgent?: boolean; about?: NoticeKind; reply?: true }
  | { type: 'do'; action: Action }
  | { type: 'wait'; ms: number }
