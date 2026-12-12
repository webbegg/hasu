/**
 * Action sounds as plain data, so the rules are testable:
 * only actions you do, short, warm (mid-low pitch), completions rise.
 * engine.ts turns a recipe into Web Audio nodes. No audio files.
 */

export type Voice = {
  kind: 'tone' | 'noise'
  /** Start, in seconds from the action. */
  at: number
  /** Tone frequency, or the noise band centre, in Hz. */
  freq: number
  /** Tone slides to this frequency while it fades. */
  glideTo?: number
  wave?: OscillatorType
  /** Noise band width: higher is narrower. */
  q?: number
  attack: number
  decay: number
  gain: number
  /** An overtone that colours a note. It is not a note itself. */
  partial?: boolean
}

export type ActionId = 'tick' | 'send' | 'park' | 'routine' | 'close'
export type FamilyId = 'hasu' | 'click' | 'wood' | 'glass' | 'bubble' | 'synth'

export const ACTIONS: { id: ActionId; label: string; hint: string; budget: number; completion?: boolean }[] = [
  { id: 'tick', label: 'Tick an item', hint: 'One checklist item done.', budget: 0.2 },
  { id: 'send', label: 'Send or approve', hint: 'Send, Save, Got it.', budget: 0.3 },
  { id: 'park', label: 'Park a thought', hint: 'Put away. Safe to forget.', budget: 0.3 },
  { id: 'routine', label: 'Finish a routine', hint: 'The last item of a checklist.', budget: 0.6, completion: true },
  { id: 'close', label: 'Close the day', hint: 'Also: end a focus block.', budget: 1, completion: true },
]

export const FAMILIES: { id: FamilyId; label: string; feel: string }[] = [
  { id: 'hasu', label: 'Hasu mix', feel: 'Clicks for small actions, wood for completions. My pick.' },
  { id: 'click', label: 'Tactile', feel: 'Soft mechanical key. Precise, physical.' },
  { id: 'wood', label: 'Wood', feel: 'Marimba mallet. Warm, organic, calm.' },
  { id: 'glass', label: 'Glass', feel: 'Soft bell. Clean, can get bright.' },
  { id: 'bubble', label: 'Bubble', feel: 'Pops. Playful, can feel childish.' },
  { id: 'synth', label: 'Synth', feel: 'Game blips. Modern, can get tiring.' },
]

export const end = (v: Voice) => v.at + v.attack + v.decay

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

const tone = (at: number, freq: number, decay: number, gain: number, o: Partial<Voice> = {}): Voice => ({
  kind: 'tone',
  wave: 'sine',
  at,
  freq,
  attack: 0.003,
  decay,
  gain,
  ...o,
})
const tri = (at: number, freq: number, decay: number, gain: number, o: Partial<Voice> = {}) =>
  tone(at, freq, decay, gain, { wave: 'triangle', ...o })
const noise = (at: number, freq: number, decay: number, gain: number, q = 1): Voice => ({
  kind: 'noise',
  at,
  freq,
  q,
  attack: 0.001,
  decay,
  gain,
})
/** Marimba: a sine with a short 4th overtone, which gives the wooden knock. */
const mallet = (at: number, note: number, decay: number, gain: number): Voice[] => [
  tone(at, midi(note), decay, gain),
  tone(at, midi(note) * 4, decay * 0.18, gain * 0.25, { partial: true }),
]
/** Soft bell: a sine with an inharmonic overtone that fades faster. */
const bell = (at: number, note: number, decay: number, gain: number, o: Partial<Voice> = {}): Voice[] => [
  tone(at, midi(note), decay, gain, { attack: 0.004, ...o }),
  tone(at, midi(note) * 2.76, decay * 0.35, gain * 0.2, { attack: 0.004, partial: true }),
]
const pop = (at: number, from: number, to: number, decay: number, gain: number) =>
  tone(at, from, decay, gain, { glideTo: to, attack: 0.002 })

const click: Record<ActionId, Voice[]> = {
  // Thock tones start at 300 Hz or more, because laptop speakers barely play below ~200 Hz.
  tick: [noise(0, 3200, 0.03, 0.45, 1.2), tone(0, 340, 0.06, 0.45, { glideTo: 220 })],
  send: [
    noise(0, 2600, 0.028, 0.4, 1.1),
    tone(0, 320, 0.05, 0.4, { glideTo: 210 }),
    noise(0.075, 3400, 0.022, 0.28, 1.4),
    tone(0.075, 420, 0.05, 0.28, { glideTo: 280 }),
  ],
  park: [tone(0, 300, 0.16, 0.6, { glideTo: 170 }), noise(0, 900, 0.06, 0.35, 0.8)],
  routine: [noise(0, 2600, 0.025, 0.25, 1.2), tri(0, 220, 0.09, 0.3), noise(0.11, 3000, 0.025, 0.25, 1.2), tri(0.11, 330, 0.14, 0.3)],
  close: [
    noise(0, 2600, 0.025, 0.2, 1.2),
    tri(0, 196, 0.1, 0.28),
    noise(0.1, 2800, 0.025, 0.2, 1.2),
    tri(0.1, 247, 0.1, 0.28),
    noise(0.2, 3000, 0.025, 0.2, 1.2),
    tri(0.2, 294, 0.3, 0.3),
  ],
}

const wood: Record<ActionId, Voice[]> = {
  tick: mallet(0, 76, 0.16, 0.5),
  send: [...mallet(0, 72, 0.12, 0.38), ...mallet(0.07, 79, 0.2, 0.38)],
  park: [...mallet(0, 55, 0.24, 0.6), noise(0, 400, 0.04, 0.2, 0.7)],
  routine: [...mallet(0, 67, 0.3, 0.4), ...mallet(0.09, 72, 0.45, 0.4)],
  close: [...mallet(0, 60, 0.6, 0.18), ...mallet(0.07, 64, 0.6, 0.18), ...mallet(0.14, 67, 0.6, 0.18), ...mallet(0.21, 72, 0.7, 0.2)],
}

const glass: Record<ActionId, Voice[]> = {
  tick: bell(0, 79, 0.18, 0.4),
  send: [...bell(0, 76, 0.12, 0.32), ...bell(0.08, 83, 0.2, 0.32)],
  park: bell(0, 64, 0.25, 0.45, { glideTo: midi(62) }),
  routine: [...bell(0, 76, 0.3, 0.35), ...bell(0.1, 84, 0.45, 0.35)],
  close: [...bell(0, 72, 0.6, 0.2), ...bell(0.08, 76, 0.6, 0.2), ...bell(0.16, 79, 0.6, 0.2), ...bell(0.24, 84, 0.7, 0.22)],
}

const bubble: Record<ActionId, Voice[]> = {
  tick: [pop(0, 500, 1100, 0.07, 0.5)],
  send: [pop(0, 380, 1200, 0.12, 0.45)],
  park: [pop(0, 600, 220, 0.14, 0.5)],
  routine: [pop(0, 450, 900, 0.09, 0.4), pop(0.11, 650, 1300, 0.12, 0.4)],
  close: [pop(0, 400, 800, 0.09, 0.35), pop(0.1, 520, 1040, 0.09, 0.35), pop(0.2, 700, 1400, 0.18, 0.35)],
}

const synth: Record<ActionId, Voice[]> = {
  tick: [tri(0, 880, 0.06, 0.35)],
  send: [tri(0, 660, 0.05, 0.3), tri(0.06, 990, 0.08, 0.3)],
  park: [tri(0, 330, 0.1, 0.35, { glideTo: 220 })],
  routine: [tri(0, 523, 0.08, 0.3), tri(0.09, 784, 0.16, 0.3)],
  close: [tri(0, 523, 0.08, 0.28), tri(0.09, 659, 0.08, 0.28), tri(0.18, 784, 0.08, 0.28), tri(0.27, 1046, 0.28, 0.3)],
}

export const RECIPES: Record<FamilyId, Record<ActionId, Voice[]>> = {
  hasu: { tick: click.tick, send: click.send, park: wood.park, routine: wood.routine, close: wood.close },
  click,
  wood,
  glass,
  bubble,
  synth,
}
