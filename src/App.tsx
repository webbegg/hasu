import { AnimatePresence, MotionConfig } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { replyAbout, replyPayload } from './domain/inbox'
import { currentBlock, loops } from './domain/selectors'
import type { Message } from './domain/types'
import { hhmm } from './domain/time'
import { useHasu } from './runtime/useHasu'
import { WAIT_MS, waitLine } from './runtime/wait'
import { Announcer } from './ui/Announcer'
import { inCardKeys } from './ui/keys'
import { historyOf, lastSeenAfter, sinceOf, type Since } from './ui/since'
import { DevBar } from './ui/DevBar'
import { Dock } from './ui/Dock'
import { Focus } from './ui/Focus'
import { Mark, type MarkState } from './ui/Mark'
import { Now } from './ui/Now'
import { haptic } from './activity/tauri'
import { openSettings, useSettingsSync } from './runtime/settings'
import { useTrackingSync } from './runtime/tracking'
import { useErase } from './runtime/data'
import { Home } from './ui/Home'
import { Stream } from './ui/Stream'
import { Status } from './ui/status'
import { TooMuch } from './ui/TooMuch'

const MODE: Record<string, string> = {
  routine: 'Routine',
  transition: 'On the move',
  focus: 'Focus',
  shallow: 'Light work',
  meeting: 'Meeting',
  break: 'Break',
  home: 'Home',
  shutdown: 'Shutdown',
  quiet: 'Quiet',
}

export function App() {
  const hasu = useHasu()
  const { state, dispatch } = hasu
  const [dev, setDev] = useState(false)
  // Waiting cards were flashed from their dock pill; the home shows them itself now (T42).
  const flash = null
  const composer = useRef<HTMLTextAreaElement>(null)
  const toComposer = useCallback(() => composer.current?.focus(), [])
  const lastEsc = useRef(0)
  // The sound follows the Settings window; the Open Hasu shortcut puts the cursor here (T34).
  useSettingsSync(state.sound, state.notices, state.plan, dispatch, () => composer.current?.focus())
  // Tracking in the Settings window follows the day's, and changes it (T35).
  useTrackingSync(state.activity, hasu.mode === 'real', dispatch)
  // Erase in the Settings window: the panel erases, then starts fresh (T36).
  useErase()

  // The home is the top card; the transcript is History, one tap away (T42, D1, D2).
  const [history, setHistory] = useState(false)

  // A long Claude wait (S19): one timer at the 10 s mark, no ticking seconds.
  // `due` names the call whose timer fired, so the line shows even if the wall clock reads 9.99 s (R4-001).
  const [due, setDue] = useState<number | null>(null)
  const waiting = hasu.waiting
  useEffect(() => {
    if (!waiting) return
    const left = WAIT_MS - (Date.now() - waiting.ms)
    const t = setTimeout(() => setDue(waiting.ms), Math.max(0, left))
    return () => clearTimeout(t)
  }, [waiting])
  const wait = waiting ? { line: waitLine(waiting.ms, Date.now(), waiting.at, due === waiting.ms), onStop: hasu.stopBrain } : undefined

  // "Since 14:05" in History (S8). `lastSeen` is a Hasu minute in memory only: set when the panel
  // hides and when History closes, forgotten on a day load. The line's place is fixed while History is open.
  const lastSeen = useRef<number | undefined>(undefined)
  const latest = useRef(state)
  const [since, setSince] = useState<Since | undefined>(undefined)
  useEffect(() => {
    lastSeen.current = lastSeenAfter(latest.current, state, lastSeen.current)
    latest.current = state
  }, [state])
  useEffect(() => {
    const on = () => {
      if (document.hidden) lastSeen.current = latest.current.now
    }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const wasHistory = useRef(false)
  useEffect(() => {
    if (history && !wasHistory.current) setSince(sinceOf(historyOf(latest.current), lastSeen.current))
    if (!history && wasHistory.current) {
      lastSeen.current = latest.current.now
      setSince(undefined)
    }
    wasHistory.current = history
  }, [history])
  // Reply on a card (S7): the composer shows "About: <title>" and the next message carries the card.
  // It follows the card: once the card is gone from the day (a restart, an erase), so is the chip.
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const about = replyAbout(state, replyTo?.card?.id)
  useEffect(() => {
    if (replyTo && !about) setReplyTo(null)
  }, [replyTo, about])
  const send = (text: string) => {
    const p = replyTo && about ? replyPayload(text, replyTo) : { text }
    hasu.send(p.text, p.regarding)
    setReplyTo(null)
  }
  const block = currentBlock(state)
  const needs = loops(state).length
  const mark: MarkState =
    state.agent.status === 'working' ? 'working' : needs ? 'needs' : block?.kind === 'quiet' ? 'quiet' : 'idle'

  const startFocus = useCallback(() => {
    if (state.focus) dispatch({ type: 'overlay', overlay: 'focus' })
    else if (block?.kind === 'focus') dispatch({ type: 'focusStart', blockId: block.id })
  }, [state.focus, block, dispatch])


  // Esc order: close the top overlay, then leave the composer. Esc twice on an empty screen: "Too much".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      // ⌘, opens Settings, as in any Mac app (T34).
      if (e.metaKey && e.key === ',') {
        e.preventDefault()
        openSettings()
        return
      }
      if (e.key === '`') {
        e.preventDefault()
        setDev((v) => !v)
        return
      }
      if (state.relief) {
        // The Too much screen owns the keys: Esc leaves it, numbers pick.
        if (e.key === 'Escape' && !typing) hasu.relief.close()
        if (e.key === 'Escape' && typing) (e.target as HTMLElement).blur()
        return
      }
      if (e.key === 'Escape') {
        if (state.overlay !== 'none') return dispatch({ type: 'overlay', overlay: 'none' })
        if (dev) return setDev(false)
        if (history && !typing) return setHistory(false)
        if (typing) return (e.target as HTMLElement).blur()
        const t = performance.now()
        if (t - lastEsc.current < 450) hasu.tooMuch()
        lastEsc.current = t
        return
      }
      // The top card owns the arrow keys (`Deck`); a choice card owns its letters (S7).
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (inCardKeys(e.target)) return
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        startFocus()
      } else if (e.key.length === 1 && state.overlay === 'none') {
        // Typing anywhere goes to the composer. No hunting for the input.
        composer.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state.overlay, state.relief, dev, history, dispatch, startFocus, hasu])

  // Motion runs even with the system's Reduce Motion on: the user's choice (L17).
  return (
    <MotionConfig reducedMotion="never">
      <div className="app" data-kind={block?.kind} data-overlay={state.relief ? 'toomuch' : state.overlay}>
        <header className="top">
          <div className="top-left">
            <Mark state={mark} />
            <span className="clock num">{hhmm(state.now)}</span>
            <Status agent={state.agent} mode={block ? MODE[block.kind] : ''} />
          </div>
          <button className="pill-quiet" onClick={hasu.tooMuch}>
            Too much
          </button>
        </header>

        <Now state={state} onFocus={startFocus} act={hasu.act} flash={flash} />
        {history ? (
          <Stream state={state} act={hasu.act} flash={flash} onBack={() => setHistory(false)} since={since} wait={wait} />
        ) : (
          <Home
            state={state}
            wait={wait}
            act={hasu.act}
            stack={hasu.stack}
            onSay={hasu.send}
            onHistory={() => setHistory(true)}
            onLine={haptic}
            onReply={(m) => {
              setReplyTo(m)
              composer.current?.focus()
            }}
            onComposer={toComposer}
            keys={state.overlay === 'none' && !state.relief}
          />
        )}
        <Announcer state={state} />
        <Dock ref={composer} state={state} onSend={send} about={about} onDropAbout={() => setReplyTo(null)} onUnpark={(id) => dispatch({ type: 'unpark', id })} />

        {/* An overlay open when Hasu starts is simply there: no entrance at launch. */}
        <AnimatePresence initial={false}>
          {state.overlay === 'focus' && state.focus && (
            <Focus
              key="focus"
              state={state}
              onPark={hasu.park}
              onHide={() => dispatch({ type: 'overlay', overlay: 'none' })}
              onEnd={hasu.endFocus}
            />
          )}
          {state.relief && <TooMuch key="toomuch" state={state} relief={hasu.relief} />}
        </AnimatePresence>

        <DevBar open={dev} setOpen={setDev} now={state.now} speed={hasu.speed} setSpeed={hasu.setSpeed} jump={hasu.jump} restart={hasu.restart} brain={hasu.brain} setBrain={hasu.setBrain} brainNote={hasu.brainNote} mode={hasu.mode} setMode={hasu.setMode} playFeed={hasu.playFeed} testNotice={hasu.testNotice} />
      </div>
    </MotionConfig>
  )
}
