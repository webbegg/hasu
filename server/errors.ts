import type { ErrorBody, ErrorKind } from '../src/brain/limits.ts'

/** What went wrong in one brain call, from what the Agent SDK showed (S18, D2). */
export type Failure = { kind: ErrorKind; resetsAt?: number }

/** Thrown by `think` when Claude did not answer; the plugin sends it as the 502 body. */
export class BrainFailure extends Error {
  kind: ErrorKind
  resetsAt?: number
  constructor(message: string, f: Failure) {
    super(message)
    this.kind = f.kind
    if (f.resetsAt !== undefined) this.resetsAt = f.resetsAt
  }
}

type Frame = {
  type?: string
  error?: string
  rate_limit_info?: { status?: string; resetsAt?: number }
  subtype?: string
  is_error?: boolean
  result?: string
  structured_output?: unknown
}

/** The SDK types give no unit: a value below 10^12 is seconds. */
const toMs = (v: number) => (v < 1e12 ? v * 1000 : v)

const parses = (t: string | undefined) => {
  try {
    JSON.parse(t ?? '')
    return true
  } catch {
    return false
  }
}

/**
 * The kind of a failed call. When several apply, the first wins: limit, signedout, timeout,
 * malformed, other. `timedOut` is Hasu's own timeout, not the caller going away.
 */
export const kindOf = (frames: unknown[], timedOut: boolean): Failure => {
  const fs = frames.filter((f): f is Frame => !!f && typeof f === 'object')
  const rejected = fs.find((f) => f.type === 'rate_limit_event' && f.rate_limit_info?.status === 'rejected')
  if (rejected) {
    const r = rejected.rate_limit_info?.resetsAt
    return typeof r === 'number' && r > 0 ? { kind: 'limit', resetsAt: toMs(r) } : { kind: 'limit' }
  }
  if (fs.some((f) => f.type === 'assistant' && f.error === 'rate_limit')) return { kind: 'limit' }
  if (fs.some((f) => f.type === 'assistant' && f.error === 'authentication_failed')) return { kind: 'signedout' }
  if (timedOut) return { kind: 'timeout' }
  const result = fs.find((f) => f.type === 'result')
  if (result && result.subtype === 'success' && !result.is_error && result.structured_output === undefined && !parses(result.result)) return { kind: 'malformed' }
  return { kind: 'other' }
}

/** The 502 body: a short raw message for the DevBar, the kind, and the reset in epoch ms. */
export const errorBody = (e: unknown): ErrorBody => {
  const error = (e instanceof Error ? e.message : String(e)).slice(0, 300)
  if (e instanceof BrainFailure) return { error, kind: e.kind, ...(e.resetsAt !== undefined ? { resetsAt: e.resetsAt } : {}) }
  return { error, kind: 'other' }
}
