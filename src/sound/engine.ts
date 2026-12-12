import type { Voice } from './recipes'

export type Mix = {
  /** 0..1 */
  volume: number
  /** Semitones, -6..+6. */
  pitch: number
  /** Master low-pass cutoff in Hz. Lower is softer. */
  softness: number
}

let ctx: AudioContext | null = null
let noiseBuffer: AudioBuffer | null = null

const audio = () => {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** -60 dB: fading further makes short sounds thin. */
const SILENT = 0.001

/** Plays a recipe now. Call it in the same handler that starts the animation, so both land together. */
export function play(voices: Voice[], mix: Mix) {
  if (!voices.length || mix.volume <= 0) return
  const ac = audio()
  schedule(ac, voices, mix, ac.currentTime + 0.005)
}

/** Builds the node graph for one sound on any context (live or offline). Returns the end time. */
export function schedule(ac: BaseAudioContext, voices: Voice[], mix: Mix, t0: number): number {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const shift = 2 ** (mix.pitch / 12)

  const out = ac.createGain()
  out.gain.value = mix.volume
  const soft = ac.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = mix.softness
  soft.Q.value = 0.5
  // A limiter, not a compressor: it only catches peaks above -2 dB and leaves the rest untouched.
  const guard = ac.createDynamicsCompressor()
  guard.threshold.value = -2
  guard.knee.value = 0
  guard.ratio.value = 20
  guard.attack.value = 0.001
  guard.release.value = 0.08
  out.connect(soft).connect(guard).connect(ac.destination)

  let last = t0
  for (const v of voices) {
    const start = t0 + v.at
    const stop = start + v.attack + v.decay
    last = Math.max(last, stop)

    const env = ac.createGain()
    env.gain.setValueAtTime(SILENT, start)
    env.gain.linearRampToValueAtTime(v.gain, start + v.attack)
    env.gain.exponentialRampToValueAtTime(SILENT, stop)
    env.connect(out)

    if (v.kind === 'tone') {
      const osc = ac.createOscillator()
      osc.type = v.wave ?? 'sine'
      osc.frequency.setValueAtTime(v.freq * shift, start)
      if (v.glideTo) osc.frequency.exponentialRampToValueAtTime(v.glideTo * shift, start + v.attack + v.decay * 0.6)
      osc.connect(env)
      osc.start(start)
      osc.stop(stop + 0.02)
    } else {
      const src = ac.createBufferSource()
      src.buffer = noiseBuffer
      const band = ac.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = v.freq * shift
      band.Q.value = v.q ?? 1
      src.connect(band).connect(env)
      src.start(start)
      src.stop(stop + 0.02)
    }
  }
  // Free the chain once the sound is over.
  if (ac instanceof AudioContext) setTimeout(() => out.disconnect(), (last - ac.currentTime + 0.1) * 1000)
  return last
}
