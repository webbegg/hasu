import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { at, hhmm } from '../domain/time'
import { fakeNow, setFake, type Brain } from '../brain/client'
import { FAKE_MODES, type FakeMode } from '../brain/fake-modes'
import type { Mode, Speed } from '../runtime/useHasu'
import { FEED_SCENES, type FeedScene } from '../activity/feed'

/** Tester-only: jump to any scene of the mock day. Not part of the product. */
const SCENES: [string, string][] = [
  ['07:00', 'Open the day'],
  ['07:14', 'Morning routine'],
  ['08:04', 'Leave warning'],
  ['08:49', "Today's 3"],
  ['09:10', 'Focus block 1'],
  ['09:39', 'Slack arrives'],
  ['10:39', 'Block ends'],
  ['11:19', 'Sync brief'],
  ['12:59', 'Lunch'],
  ['15:54', 'Pickup warning'],
  ['16:44', 'Home'],
  ['19:29', 'Bedtime'],
  ['21:29', 'Close the day'],
]

export function DevBar({
  open,
  setOpen,
  now,
  speed,
  setSpeed,
  jump,
  restart,
  brain,
  setBrain,
  brainNote,
  mode,
  setMode,
  playFeed,
  testNotice,
}: {
  open: boolean
  setOpen: (v: boolean) => void
  now: number
  speed: Speed
  setSpeed: (s: Speed) => void
  jump: (m: number) => void
  restart: () => void
  brain: Brain
  setBrain: (b: Brain) => void
  brainNote: string | null
  mode: Mode
  setMode: (m: Mode) => void
  playFeed: (scene: FeedScene) => void
  testNotice: (kind: 'card' | 'line') => void
}) {
  const mock = mode === 'mock'
  const [fake, pickFake] = useState<FakeMode | null>(fakeNow)
  const choose = (m: FakeMode | null) => {
    setFake(m)
    pickFake(m)
  }
  return (
    <div className="dev">
      <AnimatePresence>
        {open && (
          <motion.div
            className="dev-panel"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="dev-row dev-row-top">
              <div className="seg" role="group" aria-label="Day">
                {(['real', 'mock'] as Mode[]).map((m) => (
                  <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
                    {m === 'real' ? 'Real day' : 'Mock Monday'}
                  </button>
                ))}
              </div>
            </div>
            {mock && <div className="dev-scenes">
              {SCENES.map(([t, label]) => (
                <button key={t} className="dev-scene" data-past={at(t) < now || undefined} onClick={() => jump(at(t) + 0.6)}>
                  <span className="num">{t}</span>
                  {label}
                </button>
              ))}
            </div>}
            {mock && (
              <div className="dev-scenes" aria-label="Activity">
                {FEED_SCENES.map((x) => (
                  <button key={x.label} className="dev-scene" onClick={() => playFeed(x)}>
                    <span className="num">{x.at}</span>
                    {x.label}
                  </button>
                ))}
              </div>
            )}
            {mock && (
              <div className="dev-scenes" aria-label="Notice">
                <button className="dev-scene" onClick={() => testNotice('card')}>
                  <span className="num">5 s</span>
                  Notice: urgent card (close the panel)
                </button>
                <button className="dev-scene" onClick={() => testNotice('line')}>
                  <span className="num">5 s</span>
                  Notice: urgent line (close the panel)
                </button>
              </div>
            )}
            <div className="dev-row">
              {mock && <div className="seg" role="group" aria-label="Clock speed">
                {([0, 1, 10, 60] as Speed[]).map((s) => (
                  <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                    {s === 0 ? 'Pause' : `${s}×`}
                  </button>
                ))}
              </div>}
              <button className="dev-reset" onClick={restart}>
                Restart day
              </button>
              <a className="dev-reset" href="#lab">
                Sound lab
              </a>
            </div>
            <div className="dev-row">
              <div className="seg" role="group" aria-label="Brain">
                {(['mock', 'claude'] as Brain[]).map((b) => (
                  <button key={b} aria-pressed={brain === b} onClick={() => setBrain(b)}>
                    {b === 'mock' ? 'Mock brain' : 'Claude Haiku'}
                  </button>
                ))}
              </div>
              {brainNote && <span className="dev-help">{brainNote}</span>}
            </div>
            {brain === 'claude' && (
              <div className="dev-row">
                <div className="seg" role="group" aria-label="Fake brain">
                  {([null, ...FAKE_MODES] as (FakeMode | null)[]).map((m) => (
                    <button key={m ?? 'none'} aria-pressed={fake === m} onClick={() => choose(m)}>
                      {m ?? 'Real'}
                    </button>
                  ))}
                </div>
                <span className="dev-help">Fake brain needs HASU_BRAIN_FAKE=1 pnpm dev.</span>
              </div>
            )}
            <p className="dev-help">
              {mock ? '' : 'Your day follows the real clock and is saved in this browser. '}
              Try typing: "coffee", "walked 30 min", "overthinking", "close the day", "stopped: …", "too much", "stuck", "thoughts looping", "shut down", "https://youtu.be/x design tokens talk", "idea: a token linter for Figma", "file it under Baking", "what do I have on tokens", "my topics", "where did my time go", "pause tracking", "count Figma as code", "WhatsApp is private", "remind me to call the dentist at 10:15", "move pickup to 17:00", "what's next".
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      <button className="dev-pill" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dev-tag">TEST</span>
        <span className="num">{hhmm(now)}</span>
        <span className="faint">{mock ? (speed ? `${speed}×` : 'paused') : 'live'}</span>
      </button>
    </div>
  )
}
