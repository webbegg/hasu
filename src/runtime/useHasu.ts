import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { initialState, reduce } from '../domain/machine'
import type { Action, CardAction, Minute, NoticeKind, State, Step } from '../domain/types'
import { noticeAllowed } from '../domain/notice'
import { asReplies, messagesOf } from '../domain/inbox'
import { conventions, react, reply } from '../mock/assistant'
import { ask, saveBrain, savedBrain, type Brain } from '../brain/client'
import { fromRules } from '../brain/fallback'
import { BrainStopped, whyOf } from '../brain/errors'
import { stoppedSteps } from './wait'
import { catchUp, due, focusKey, focusSummary, rules } from '../mock/script'
import { findCard, pausedNow } from '../domain/selectors'
import { afterTick } from '../domain/pause'
import { openRitual } from '../domain/rituals'
import { choseSteps, learn } from '../domain/relief'
import type { Feeling } from '../domain/types'
import { dayKey, minuteOf, openAt, realDay, restore, serialize, type Own } from '../domain/live'
import { archive, journalOf, prevOf, recordOf, runsOf, upsert, type DayRecord } from '../domain/journal'
import { ideasOf } from '../domain/ideas'
import { freshen, patternsOf } from '../domain/insights'
import { EMPTY_ACTIVITY, focusRate } from '../domain/activity'
import { desktop, toEvent, trayStep, type FeedScene } from '../activity/feed'
import { at } from '../domain/time'
import { playSound, soundFor } from '../sound/hasu'
import { storage } from './store'
import { asksForNotifications, browserNotifiesHere, useNotice } from './notice'
import { cutReply } from '../ui/more'
import { changeBySaying, openSettings, ownSettings, shellInvoke, wantsSettings } from './settings'
import { settingsSaid } from '../domain/said'
import { DEFAULT_SETTINGS } from '../domain/settings'
import { plain } from '../domain/typed'

/** Simulated minutes per real second. 0 pauses the day. */
export type Speed = 0 | 1 | 10 | 60
const SPEEDS: Record<Speed, number> = { 0: 0, 1: 1 / 60, 10: 10 / 60, 60: 1 }

/** Your real day, or the mock Monday for testing. */
export type Mode = 'real' | 'mock'
const MODE_KEY = 'hasu.mode'
const DAY_KEY = 'hasu.day'
const savedMode = (): Mode => (storage.getItem(MODE_KEY) === 'mock' ? 'mock' : 'real')
const JOURNAL_KEY = 'hasu.journal'

/** Memory. The first run seeds a mock history, so learning has days to learn from. */
const loadJournal = (d: Date): DayRecord[] => journalOf(storage.getItem(JOURNAL_KEY), d)
const saveJournal = (j: DayRecord[]) => storage.setItem(JOURNAL_KEY, JSON.stringify(j))

const IDEAS_KEY = 'hasu.ideas'

/** Topics and ideas last across days. The first run seeds made-up ones, so recall has something to show. */
const loadIdeas = (d: Date): Pick<State, 'topics' | 'ideas'> => ideasOf(storage.getItem(IDEAS_KEY), d)

const INSIGHTS_KEY = 'hasu.insights'

/** Kept and dropped insights last across days. */
const loadInsights = (): State['insights'] => {
  try {
    const saved = JSON.parse(storage.getItem(INSIGHTS_KEY) ?? 'null')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch {
    return {}
  }
}

/** Your day and notices (T36) for a day that has none of its own: as last heard, or saved. */
const own = (): Own => ownSettings(storage.getItem('hasu.settings'))

/** Open the saved day for `d`. A day left from another date goes into memory first. */
const loadDay = (d: Date) => {
  const raw = storage.getItem(DAY_KEY)
  const journal = archive(raw, loadJournal(d), d)
  saveJournal(journal)
  const s = restore(raw, d, journal, own())
  // A kept insight the journal shows again can be offered once more, later (S20).
  return { ...s, ...loadIdeas(d), insights: freshen(loadInsights(), s.patterns) }
}

/** Today's record, and yesterday closed from Open, kept in memory as they change. */
const remember = (s: State, d: Date) => {
  let j = upsert(loadJournal(d), recordOf(s, dayKey(d)))
  const p = s.prev
  const old = p && j.find((r) => r.date === p.date)
  if (p?.closed && old && !old.closed) j = upsert(j, { ...old, closed: true, mood: p.mood, easy: true })
  saveJournal(j)
}

/** Urgent lines reach you when Hasu is in a background tab. Silent: Hasu never makes sound on its own. */
const notify = (s: State, text: string | undefined, about?: NoticeKind) => {
  if (!noticeAllowed(s, about, s.now) || !browserNotifiesHere(text, s.real)) return
  new Notification('Hasu', { body: text, silent: true, tag: 'hasu' })
}

type Job = { steps: () => Step[] | Promise<Step[]>; instant?: boolean; before?: () => void }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let seq = 0
const mid = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`

/**
 * The runtime: one reducer, a simulated clock, and a step runner that plays
 * the assistant's steps one at a time (thinking, typing, cards).
 */
export const useHasu = () => {
  const [mode, setModeState] = useState<Mode>(savedMode)
  /** The date the real day belongs to. */
  const day = useRef(new Date())
  const [state, rawDispatch] = useReducer(reduce, undefined, () => (mode === 'real' ? openAt(loadDay(day.current), day.current) : initialState()))
  const ref = useRef<State>(state)
  const [speed, setSpeed] = useState<Speed>(10)
  const [brain, setBrainState] = useState<Brain>(savedBrain)
  const brainRef = useRef(brain)
  const [brainNote, setBrainNote] = useState<string | null>(null)
  /** A Claude call in flight (S19): wall-clock ms and Hasu's minute when it started. Never set by the mock brain. */
  const [waiting, setWaiting] = useState<{ ms: number; at: number } | null>(null)
  const brainStop = useRef<AbortController | null>(null)
  /** Stop on the live line: aborts the call in flight. */
  const stopBrain = useCallback(() => brainStop.current?.abort(), [])
  const setBrain = useCallback((b: Brain) => {
    brainRef.current = b
    saveBrain(b)
    setBrainState(b)
    setBrainNote(null)
  }, [])

  const dispatch = useCallback((a: Action) => {
    ref.current = reduce(ref.current, a)
    rawDispatch(a)
  }, [])

  const queue = useRef<Job[]>([])
  const running = useRef(false)
  const generation = useRef(0)
  const ruleKeys = useRef(new Set<string>())

  const play = useCallback(
    async (steps: Step[], instant: boolean, gen: number) => {
      for (const step of steps) {
        if (gen !== generation.current) return
        switch (step.type) {
          case 'do':
            dispatch(step.action)
            break
          case 'wait':
            if (!instant) await wait(step.ms)
            break
          case 'think':
            dispatch({ type: 'agent', status: 'working', activity: step.activity })
            if (!instant) await wait(step.ms)
            break
          case 'say':
          case 'card': {
            // The line, then the card, each with the step's urgent and reply (T41).
            const messages = messagesOf(step, ref.current, mid)
            const line = messages.find((m) => !m.card)
            const card = messages.find((m) => m.card)
            const text = line?.text
            if (step.urgent) notify(ref.current, text, step.about)
            // Typing is its own signal: drop the live line so the two never show together.
            dispatch({ type: 'agent', status: 'working' })
            if (instant || !line || !text) {
              for (const message of messages) dispatch({ type: 'post', message })
              break
            }
            const id = line.id
            dispatch({ type: 'post', message: { ...line, text: '', streaming: true } })
            // Only the part shown before More is typed; the rest arrives whole, so nothing shrinks (T38).
            const words = cutReply(text).head.split(/(\s+)/)
            let out = ''
            for (let i = 0; i < words.length; i++) {
              if (gen !== generation.current) return
              out += words[i]
              if (i % 2 === 0) {
                dispatch({ type: 'stream', id, text: out })
                await wait(22 + Math.random() * 26)
              }
            }
            dispatch({ type: 'stream', id, text, done: true })
            if (card) {
              await wait(160)
              // The day may have changed while typing (mode switch, restart, midnight).
              if (gen !== generation.current) return
              dispatch({ type: 'post', message: { ...card, at: ref.current.now } })
            }
            await wait(260)
            break
          }
        }
      }
    },
    [dispatch],
  )

  const pump = useCallback(async () => {
    if (running.current) return
    running.current = true
    const gen = generation.current
    while (queue.current.length && gen === generation.current) {
      const job = queue.current.shift()!
      job.before?.()
      await play(await job.steps(), !!job.instant, gen)
    }
    if (gen === generation.current) {
      dispatch({ type: 'agent', status: 'idle' })
      running.current = false
    }
  }, [dispatch, play])

  const enqueue = useCallback(
    (job: Job) => {
      queue.current.push(job)
      void pump()
    },
    [pump],
  )

  const runRules = useCallback(() => {
    for (const r of rules(ref.current)) {
      if (ruleKeys.current.has(r.key)) continue
      ruleKeys.current.add(r.key)
      enqueue({ steps: () => r.steps })
    }
  }, [enqueue])

  /** Jumping to `to`: old scenes are skipped, the current block's are played. */
  const catchUpTo = useCallback(
    (to: Minute) => {
      const { skip, play: scenes } = catchUp(ref.current, to)
      dispatch({ type: 'fired', ids: [...skip, ...scenes.map((e) => e.id)] })
      scenes.forEach((e, i) => enqueue({ steps: () => e.steps(ref.current), instant: i < scenes.length - 1 }))
    },
    [dispatch, enqueue],
  )

  /** Inside a pause until a time (T39) at the last tick: what came due meanwhile is caught up after it. */
  const wasPaused = useRef(false)

  const advance = useCallback(
    (to: Minute) => {
      const from = ref.current.now
      const pause = ref.current.pause
      dispatch({ type: 'tick', now: to })
      // A pause until a time (T39): the day's scenes wait, then are caught up once. The rules filter themselves.
      const t = afterTick(wasPaused.current, pause, ref.current)
      wasPaused.current = t.held
      if (!t.held && t.line) {
        const text = t.line
        enqueue({ steps: () => [{ type: 'say', text }] })
      }
      if (!t.held && t.catchUp) catchUpTo(to)
      else if (!t.held) {
        const scenes = due(ref.current, from, to)
        if (scenes.length) {
          dispatch({ type: 'fired', ids: scenes.map((e) => e.id) })
          for (const e of scenes) enqueue({ steps: () => e.steps(ref.current) })
        }
      }
      runRules()
    },
    [dispatch, enqueue, runRules, catchUpTo],
  )

  /** Drop everything in flight: a new day or a new mode starts clean. */
  const stop = useCallback(() => {
    generation.current++
    queue.current = []
    running.current = false
    ruleKeys.current.clear()
  }, [])

  const jump = useCallback(
    (to: Minute) => {
      if (to < ref.current.now) {
        stop()
        dispatch({ type: 'reset', state: initialState(to) })
      } else {
        dispatch({ type: 'tick', now: to })
      }
      // Still inside a pause until a time (T39): the day's scenes wait for its end.
      wasPaused.current = pausedNow(ref.current)
      if (!wasPaused.current) catchUpTo(to)
      runRules()
    },
    [dispatch, runRules, stop, catchUpTo],
  )

  /** Open the real day for `d`: restore what was saved, then catch up to now. */
  const openDay = useCallback(
    (d: Date) => {
      stop()
      day.current = d
      dispatch({ type: 'reset', state: openAt(loadDay(d), d) })
      jump(minuteOf(d))
    },
    [dispatch, jump, stop],
  )

  // The clock: real time on a real day, simulated on the mock Monday.
  useEffect(() => {
    if (mode === 'real') {
      const t = setInterval(() => {
        const d = new Date()
        if (dayKey(d) !== dayKey(day.current)) openDay(d)
        else advance(minuteOf(d))
      }, 5000)
      return () => clearInterval(t)
    }
    if (!speed) return
    const step = SPEEDS[speed] / 4
    const t = setInterval(() => advance(Math.min(24 * 60 - 1, ref.current.now + step)), 250)
    return () => clearInterval(t)
  }, [mode, speed, advance, openDay])

  // The real day is saved as it changes, and its record goes to memory when it differs.
  const remembered = useRef('')
  useEffect(() => {
    if (!state.real) return
    storage.setItem(DAY_KEY, serialize(state, day.current))
    const sig = JSON.stringify([recordOf(state, ''), state.prev])
    if (sig === remembered.current) return
    remembered.current = sig
    remember(state, day.current)
  }, [state])

  // Ideas are saved when they change. The mock Monday's never are.
  useEffect(() => {
    if (state.real) storage.setItem(IDEAS_KEY, JSON.stringify({ topics: state.topics, ideas: state.ideas }))
  }, [state.real, state.topics, state.ideas])
  useEffect(() => {
    if (state.real) storage.setItem(INSIGHTS_KEY, JSON.stringify(state.insights))
  }, [state.real, state.insights])

  // The desktop tracker, when Hasu runs in the desktop shell. Real days only.
  useEffect(() => {
    const bridge = desktop()
    if (mode !== 'real' || !bridge) return
    return bridge.onActivity((raw) => {
      const e = toEvent(raw)
      if (!e) return
      dispatch({ type: 'activity', events: [e] })
      runRules()
    })
  }, [mode, dispatch, runRules])

  // Ask for notifications once, on your first touch of a real day.
  useEffect(() => {
    if (!asksForNotifications(mode === 'real')) return
    const ask = () => void Notification.requestPermission()
    window.addEventListener('pointerdown', ask, { once: true })
    return () => window.removeEventListener('pointerdown', ask)
  }, [mode])

  const setMode = useCallback(
    (m: Mode) => {
      storage.setItem(MODE_KEY, m)
      setModeState(m)
      if (m === 'real') return openDay(new Date())
      stop()
      dispatch({ type: 'reset', state: initialState() })
      jump(ref.current.now)
    },
    [dispatch, openDay, stop, jump],
  )

  /** Answer one message you sent. */
  const answer = useCallback(
    (t: string, id?: string) =>
      enqueue({
        before: () => dispatch({ type: 'unqueue', id }),
        steps: async () => {
          const fixed = conventions(t, ref.current)
          // Every answer is a reply: never held in focus (T41).
          if (fixed || brainRef.current === 'mock') return asReplies([{ type: 'think', activity: 'Reading', ms: 450 }, ...(fixed ?? reply(t, ref.current))])
          dispatch({ type: 'agent', status: 'working', activity: 'Reading' })
          const control = new AbortController()
          brainStop.current = control
          try {
            setWaiting({ ms: Date.now(), at: ref.current.now })
            const { steps, ms } = await ask(t, ref.current, mid, control.signal)
            setBrainNote(`Claude answered in ${(ms / 1000).toFixed(1)} s.`)
            return asReplies(steps)
          } catch (e) {
            // Stop: one line, no rules answer, nothing changed (S19).
            if (e instanceof BrainStopped) {
              setBrainNote('Stopped by you.')
              return asReplies(stoppedSteps(ref.current.now))
            }
            setBrainNote(`Claude failed: ${e instanceof Error ? e.message : String(e)}. The mock answered.`)
            const offline = typeof navigator !== 'undefined' && navigator.onLine === false
            return asReplies(fromRules(reply(t, ref.current), whyOf(e, offline, Date.now())))
          } finally {
            if (brainStop.current === control) brainStop.current = null
            setWaiting(null)
          }
        },
      }),
    [dispatch, enqueue],
  )

  // The menu bar lotus's Pause and Resume do what typing them does, without a message from you.
  useEffect(() => {
    const bridge = desktop()
    if (!bridge?.onTray) return
    return bridge.onTray((a) => {
      const step = trayStep(a, mode === 'real')
      if (step.phrase) answer(step.phrase)
      else bridge.setPaused?.(step.paused)
    })
  }, [mode, answer])
  // The menu offers Resume only while a real day's tracking is paused.
  const paused = mode === 'real' && state.activity.paused
  useEffect(() => {
    desktop()?.setPaused?.(paused)
  }, [paused])

  const send = useCallback(
    (text: string, regarding?: string) => {
      // Read with plain quotes, so a rule phrase typed in the Mac app is still a rule phrase.
      const t = plain(text).trim()
      if (!t) return
      const id = mid()
      // Reply on a card (T42): your message carries the card it is about; it settles nothing.
      dispatch({ type: 'send', id, text: t, ...(regarding ? { regarding } : {}) })
      // "settings": the window opens (T34). Everything in it can also be said here.
      if (wantsSettings(t)) {
        const text = openSettings() ? 'Settings are open.' : 'Settings are only in the Mac app. You can say what to change here, like "mute".'
        return enqueue({ before: () => dispatch({ type: 'unqueue', id }), steps: () => [{ type: 'say', text, reply: true }] })
      }
      // Appearance, open at login and the shortcuts, said here as in the window (T37).
      if (settingsSaid(t, DEFAULT_SETTINGS)) {
        return enqueue({
          before: () => dispatch({ type: 'unqueue', id }),
          steps: async () => {
            dispatch({ type: 'agent', status: 'working', activity: 'Changing a setting' })
            return [{ type: 'say', text: await changeBySaying(t, shellInvoke()), reply: true }]
          },
        })
      }
      answer(t, id)
    },
    [dispatch, answer, enqueue],
  )

  // Opening Hasu on a real day catches up from the last save to now.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    if (!ref.current.real) return
    jump(minuteOf(new Date()))
    // Closed mid-answer: your last message still gets its answer.
    const last = ref.current.messages.at(-1)
    if (last?.from === 'you' && last.text) answer(last.text)
  }, [jump, answer])

  const act = useCallback(
    (cardId: string, action: CardAction, opts: { quiet?: boolean } = {}) => {
      const sound = !opts.quiet && ref.current.sound && soundFor(findCard(ref.current, cardId), action)
      if (sound) playSound(sound)
      dispatch({ type: 'card', cardId, action })
      // A chip on an answer card is your next message, in its words.
      if (action.type === 'tap') return send(action.label)
      const follow = react(cardId, action, ref.current)
      if (follow.length) enqueue({ steps: () => follow })
    },
    [dispatch, enqueue, send],
  )

  /** End focus now, with the same summary as a block that runs out. */
  const endFocus = useCallback(() => {
    const key = focusKey(ref.current)
    if (!ref.current.focus || ruleKeys.current.has(key)) return
    ruleKeys.current.add(key)
    if (ref.current.sound) playSound('close')
    const steps = focusSummary(ref.current)
    dispatch({ type: 'overlay', overlay: 'none' })
    enqueue({ steps: () => steps })
  }, [dispatch, enqueue])

  /** Start over: the mock Monday from 07:10, or today from now with nothing in it. */
  const restart = useCallback(() => {
    stop()
    if (!ref.current.real) {
      dispatch({ type: 'reset', state: initialState() })
      // Even with the clock paused, what is due now plays now (Open the day).
      return jump(ref.current.now)
    }
    const d = new Date()
    day.current = d
    const j = loadJournal(d)
    // Ideas are memory, like the journal: a restart keeps them.
    // App rules are yours: a restart keeps them. Today's stretches start again.
    const { apps, hidden } = ref.current.activity
    // So are your day and notices (T36).
    const mine = own()
    const plan = ref.current.plan ?? mine.plan
    const notices = ref.current.notices ?? mine.notices
    const patterns = patternsOf(j)
    // Not useful and the one pause question are memory too: a restart keeps them (F140).
    const { muted, asked } = ref.current
    dispatch({
      type: 'reset',
      state: {
        ...realDay(
          d,
          {
            ...loadIdeas(d),
            insights: freshen(loadInsights(), patterns),
            activity: { ...EMPTY_ACTIVITY, apps, hidden },
            ...(plan ? { plan } : {}),
            ...(notices ? { notices } : {}),
            ...(muted ? { muted } : {}),
            ...(asked ? { asked } : {}),
          },
          prevOf(j, d),
          learn(j),
          patterns,
          focusRate(j),
        ),
        journalDays: j.length,
        runs: runsOf(j, dayKey(d)),
      },
    })
    jump(minuteOf(d))
  }, [dispatch, jump, stop])

  /** "Too much": a ritual in progress shrinks to one question first. Otherwise, "What is happening?". */
  const tooMuch = useCallback(() => {
    if (ref.current.relief) return
    const ritual = openRitual(ref.current)
    if (!ritual || ritual.easy) return dispatch({ type: 'relief', id: mid() })
    dispatch({ type: 'card', cardId: ritual.id, action: { type: 'easy' } })
    enqueue({ steps: () => [{ type: 'say', text: 'OK. One question only. Press Too much again for help with the rest.' }] })
  }, [dispatch, enqueue])

  /** The Too much screen. Each call is one tap. */
  const relief = useMemo(() => {
    /** After a choice: what Hasu says, and the check when it is due now. */
    const after = (id: string | undefined) => {
      const r = ref.current.reliefs.find((x) => x.id === id)
      // It answers your tap: the "Today, smaller" brief stays (T41).
      const steps = r ? asReplies(choseSteps(ref.current, r)) : []
      if (steps.length) enqueue({ steps: () => steps })
      runRules()
    }
    return {
      feel: (feeling: Feeling) => dispatch({ type: 'feel', feeling, id: ref.current.relief?.id ?? mid() }),
      more: () => dispatch({ type: 'reliefMore' }),
      choose: (measure: string) => {
        const id = ref.current.relief?.id
        dispatch({ type: 'reliefChoose', measure })
        if (!ref.current.relief) after(id)
      },
      done: () => {
        dispatch({ type: 'reliefDone' })
        runRules()
      },
      worry: (text: string) => {
        const id = ref.current.relief?.id
        dispatch({ type: 'worry', id: mid(), text })
        after(id)
      },
      log: () => {
        const id = ref.current.relief?.id
        dispatch({ type: 'reliefLog' })
        after(id)
      },
      close: () => {
        dispatch({ type: 'reliefClose' })
        runRules()
      },
    }
  }, [dispatch, enqueue, runRules])

  /** TEST bar: jump to a scene's time, then play its made-up activity. Mock Monday only. */
  const playFeed = useCallback(
    (scene: FeedScene) => {
      if (ref.current.real) return
      jump(at(scene.at))
      const { apps, hidden } = ref.current.activity
      dispatch({ type: 'reset', state: { ...ref.current, activity: { ...EMPTY_ACTIVITY, apps, hidden } } })
      dispatch({ type: 'activity', events: scene.events })
      runRules()
    },
    [dispatch, jump, runRules],
  )

  /**
   * TEST bar, mock Monday only: in 5 s, an urgent card or line, so you can close the panel and
   * see it come as a notice (T31).
   */
  const testNotice = useCallback(
    (kind: 'card' | 'line') => {
      if (ref.current.real) return
      setTimeout(() => {
        if (ref.current.real) return
        const why = '2 h 10 min at the computer with no break.'
        const card = { kind: 'nudge', id: `nudge-test-${mid()}`, signal: 'hyperfocus', action: 'stand', why, status: 'open' } as const
        const step: Step = kind === 'card' ? { type: 'card', urgent: true, card } : { type: 'say', urgent: true, text: 'Leave now. School at 16:30.' }
        enqueue({ steps: () => [step] })
      }, 5000)
    },
    [enqueue],
  )

  // Dev builds: the shell's HASU_NOTICE_E2E run asks for a test notice (mock Monday only).
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const ev = (globalThis as { __TAURI__?: { event?: { listen: (n: string, f: (e: { payload: unknown }) => void) => Promise<() => void> } } }).__TAURI__?.event
    const off = ev?.listen('hasu://notice-demo', (e) => testNotice(e.payload === 'line' ? 'line' : 'card'))
    return () => void off?.then((un) => un()).catch(() => {})
  }, [testNotice])

  /** Park a thought you typed (focus overlay). */
  const park = useCallback(
    (text: string) => {
      if (ref.current.sound) playSound('park')
      dispatch({ type: 'park', id: mid(), text })
    },
    [dispatch],
  )

  /** Going through the stack (T25). Dismiss is silent, like Skip; Later is a park; all clear is a finish. */
  const stack = useMemo(
    () => ({
      dismiss: (cardId: string) => dispatch({ type: 'dismiss', cardId }),
      undismiss: (cardId: string) => dispatch({ type: 'undismiss', cardId }),
      later: (cardId: string, until: number) => {
        if (ref.current.sound) playSound('park')
        dispatch({ type: 'later', cardId, until })
      },
      clear: () => {
        if (ref.current.sound) playSound('routine')
      },
    }),
    [dispatch],
  )

  // While the panel is closed, the newest urgent card or line comes as a notice (T31).
  useNotice(state, act, dispatch)

  return useMemo(
    () => ({ state, dispatch, send, act, park, jump, speed, setSpeed, restart, endFocus, brain, setBrain, brainNote, waiting, stopBrain, mode, setMode, tooMuch, relief, playFeed, testNotice, stack }),
    [state, dispatch, send, act, park, jump, speed, restart, endFocus, brain, setBrain, brainNote, waiting, stopBrain, mode, setMode, tooMuch, relief, playFeed, testNotice, stack],
  )
}

export type Hasu = ReturnType<typeof useHasu>
