import { MotionConfig } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { play, type Mix } from '../sound/engine'
import { ACTIONS, FAMILIES, RECIPES, type ActionId, type FamilyId } from '../sound/recipes'
import { Demo } from './Demos'
import { modernName } from '../domain/legacy'
import { storage } from '../runtime/store'
import { ScrollArea } from '../ui/ScrollArea'
import './lab.css'

/** Throwaway tester page: hear every action sound with its animation, pick one per action. */

type Pick = FamilyId | 'none'
type Saved = { picks: Record<ActionId, Pick>; mix: Mix }

const KEY = 'hasu.soundlab.v2'
const DEFAULT: Saved = {
  picks: { tick: 'hasu', send: 'hasu', park: 'hasu', routine: 'hasu', close: 'hasu' },
  mix: { volume: 0.8, pitch: 0, softness: 6000 },
}
const load = (): Saved => {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? '')
    // Picks saved before the rename name the old family.
    const picks = Object.fromEntries(Object.entries({ ...DEFAULT.picks, ...s.picks }).map(([a, p]) => [a, modernName(p as string)])) as Saved['picks']
    return { picks, mix: { ...DEFAULT.mix, ...s.mix } }
  } catch {
    return DEFAULT
  }
}

const zero = (): Record<ActionId, number> => ({ tick: 0, send: 0, park: 0, routine: 0, close: 0 })

export function SoundLab() {
  const [saved, setSaved] = useState(load)
  const [pulse, setPulse] = useState(zero)
  const [running, setRunning] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const timers = useRef<number[]>([])
  const { picks, mix } = saved

  useEffect(() => storage.setItem(KEY, JSON.stringify(saved)), [saved])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const fire = (action: ActionId, family: Pick) => {
    if (family !== 'none') play(RECIPES[family][action], mix)
    setPulse((p) => ({ ...p, [action]: p[action] + 1 }))
  }
  const choose = (action: ActionId, family: Pick) => {
    setSaved((s) => ({ ...s, picks: { ...s.picks, [action]: family } }))
    fire(action, family)
  }
  const setMix = (m: Partial<Mix>) => setSaved((s) => ({ ...s, mix: { ...s.mix, ...m } }))

  const stop = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setRunning(null)
  }
  const sequence = (id: string, steps: ActionId[], gap: number) => {
    stop()
    setRunning(id)
    steps.forEach((a, i) => timers.current.push(window.setTimeout(() => fire(a, picks[a]), i * gap)))
    timers.current.push(window.setTimeout(() => setRunning(null), steps.length * gap))
  }

  const copy = async () => {
    const text = ACTIONS.map((a) => `${a.label}: ${label(picks[a.id])}`).join('\n')
    const m = `Volume ${Math.round(mix.volume * 100)}%, pitch ${mix.pitch > 0 ? '+' : ''}${mix.pitch}, softness ${mix.softness} Hz`
    await navigator.clipboard.writeText(`Hasu sounds\n${text}\n${m}`)
    setCopied(true)
    timers.current.push(window.setTimeout(() => setCopied(false), 1500))
  }

  return (
    <MotionConfig reducedMotion="never">
      <ScrollArea className="lab-page">
      <main className="lab">
        <header className="lab-head">
          <a className="lab-back" href="#">
            ← Hasu
          </a>
          <h1>Sound lab</h1>
          <p>
            Sounds only follow things you do. Tap a family to hear it with its animation. The one you tap last in a row is your
            pick. Use "10 in a row" to check it still feels good the tenth time.
          </p>
          <p className="lab-note">Hear nothing? Check the system volume and that this browser tab is not muted.</p>
        </header>

        <section className="lab-mix" aria-label="Mix">
          <Slider label="Volume" value={mix.volume} min={0} max={1} step={0.05} show={`${Math.round(mix.volume * 100)}%`} onChange={(v) => setMix({ volume: v })} />
          <Slider label="Pitch" value={mix.pitch} min={-6} max={6} step={1} show={mix.pitch === 0 ? '0' : `${mix.pitch > 0 ? '+' : ''}${mix.pitch} st`} onChange={(v) => setMix({ pitch: v })} />
          <Slider label="Softness" value={-mix.softness} min={-9000} max={-1200} step={200} show={mix.softness >= 6000 ? 'natural' : mix.softness >= 3000 ? 'soft' : 'very soft'} onChange={(v) => setMix({ softness: -v })} />
        </section>

        <ul className="lab-legend">
          {FAMILIES.map((f) => (
            <li key={f.id}>
              <strong>{f.label}</strong> {f.feel}
            </li>
          ))}
        </ul>

        <ol className="lab-rows">
          {ACTIONS.map((a) => (
            <li key={a.id} className="lab-row">
              <div className="lab-action">
                <strong>{a.label}</strong>
                <span>{a.hint}</span>
              </div>
              <Demo action={a.id} pulse={pulse[a.id]} />
              <div className="lab-chips" role="radiogroup" aria-label={`${a.label} sound`}>
                {[...FAMILIES.map((f) => f.id), 'none' as const].map((f) => (
                  <button key={f} role="radio" aria-checked={picks[a.id] === f} className="lab-chip" onClick={() => choose(a.id, f)}>
                    {label(f)}
                  </button>
                ))}
              </div>
              <button
                className="lab-repeat"
                onClick={() => (running === a.id ? stop() : sequence(a.id, Array(10).fill(a.id), 1200))}
              >
                {running === a.id ? 'Stop' : '10 in a row'}
              </button>
            </li>
          ))}
        </ol>

        <section className="lab-set">
          <div>
            <h2>Your set</h2>
            <p>
              {ACTIONS.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ' · '}
                  {a.label}: <b>{label(picks[a.id])}</b>
                </span>
              ))}
            </p>
          </div>
          <div className="lab-set-actions">
            <button className="btn" onClick={() => setSaved(DEFAULT)}>
              Reset
            </button>
            <button
              className="btn"
              onClick={() => (running === 'set' ? stop() : sequence('set', ACTIONS.map((a) => a.id), 1100))}
            >
              {running === 'set' ? 'Stop' : 'Play my set'}
            </button>
            <button className="btn primary" onClick={copy}>
              {copied ? 'Copied' : 'Copy choices'}
            </button>
          </div>
        </section>
      </main>
      </ScrollArea>
    </MotionConfig>
  )
}

const label = (f: Pick) => (f === 'none' ? 'None' : FAMILIES.find((x) => x.id === f)!.label)

function Slider(p: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <label className="lab-slider">
      <span>
        {p.label} <span className="faint num">{p.show}</span>
      </span>
      <input
        type="range"
        name={p.label.toLowerCase()}
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))}
      />
    </label>
  )
}
