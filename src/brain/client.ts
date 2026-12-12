import type { State, Step } from '../domain/types'
import { brief, toSteps } from './wire'
import { storage } from '../runtime/store'
import type { FakeMode } from './fake-modes'
import { BRAIN_TIMEOUT_MS, type ErrorBody, type ErrorKind } from './limits'
import { BrainError, BrainStopped } from './errors'

export type Brain = 'mock' | 'claude'

const KEY = 'hasu.brain'
export const savedBrain = (): Brain => (storage.getItem(KEY) === 'claude' ? 'claude' : 'mock')
export const saveBrain = (b: Brain) => storage.setItem(KEY, b)

/**
 * A usage limit with a reset, held in memory only (S18): never in a `hasu.*` key, so after
 * a reload the next call finds out again.
 */
let held: BrainError | null = null

/** The TEST bar's fake brain mode (S17): memory only, never stored. */
let fake: FakeMode | null = null
export const fakeNow = () => fake
/** Picking a mode also clears a held limit, so leaving the fake `limit` reaches the server again (F122). */
export const setFake = (mode: FakeMode | null) => {
  fake = mode
  held = null
}

const KINDS: ErrorKind[] = ['timeout', 'signedout', 'limit', 'malformed', 'other']

/**
 * The caller's signal and a timeout as one signal, by hand: `AbortSignal.any` is missing in the
 * web view of macOS 13 to 14.3 (R4-002), and a plain timer lets the tests move the clock (R3-001).
 */
const withTimeout = (ms: number, signal?: AbortSignal) => {
  const control = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    control.abort(new DOMException('no answer in time', 'TimeoutError'))
  }, ms)
  const onAbort = () => control.abort(signal?.reason)
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  return {
    signal: control.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    },
  }
}

/**
 * Ask the dev-server brain. Throws a `BrainError` with its kind when Claude can't help,
 * or `BrainStopped` when the caller's signal aborts (Stop, S19).
 */
export async function ask(text: string, s: State, uid: (p: string) => string, signal?: AbortSignal): Promise<{ steps: Step[]; ms: number }> {
  if (held && Date.now() < held.resetsAt!) throw held
  held = null
  const stop = withTimeout(BRAIN_TIMEOUT_MS + 5_000, signal)
  const failed = (e: unknown) => {
    if (signal?.aborted) return new BrainStopped()
    if (stop.timedOut()) return new BrainError('timeout', `no answer within ${(BRAIN_TIMEOUT_MS + 5_000) / 1000} s`)
    return new BrainError('other', e instanceof Error ? e.message : String(e))
  }
  let res: Response
  let data: { wire?: unknown; ms?: number } & Partial<ErrorBody>
  try {
    res = await fetch('/api/brain', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(fake ? { 'x-hasu-fake': fake } : {}) },
      body: JSON.stringify({ text, context: brief(s, text) }),
      signal: stop.signal,
    })
    data = await res.json().catch((e: unknown) => {
      if (stop.signal.aborted) throw e
      return {}
    })
  } catch (e) {
    throw failed(e)
  } finally {
    stop.done()
  }
  if (!res.ok) {
    const kind = KINDS.includes(data.kind as ErrorKind) ? (data.kind as ErrorKind) : 'other'
    const resetsAt = kind === 'limit' && typeof data.resetsAt === 'number' ? data.resetsAt : undefined
    const error = new BrainError(kind, data.error ?? `status ${res.status}`, resetsAt)
    if (resetsAt !== undefined) held = error
    throw error
  }
  const steps = toSteps(data.wire, s, uid, text)
  // Any null from toSteps, for any reason, is an answer that did not fit (F79).
  if (!steps) throw new BrainError('malformed', 'the answer did not fit the wire')
  return { steps, ms: data.ms ?? 0 }
}
