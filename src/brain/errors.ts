import { BRAIN_TIMEOUT_MS, type ErrorKind } from './limits'

/** Claude did not answer, with why (S18). `resetsAt` is epoch ms, for a usage limit. */
export class BrainError extends Error {
  kind: ErrorKind
  resetsAt?: number
  constructor(kind: ErrorKind, message: string, resetsAt?: number) {
    super(message)
    this.kind = kind
    if (resetsAt !== undefined) this.resetsAt = resetsAt
  }
}

/** You pressed Stop (S19). Not a failure, so not a kind. */
export class BrainStopped extends Error {
  constructor() {
    super('Stopped by you.')
  }
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const pad = (n: number) => String(n).padStart(2, '0')

/** A reset in the Mac's local clock, not Hasu's day clock. */
const resetLine = (resetsAt: number, nowMs: number) => {
  const r = new Date(resetsAt)
  const n = new Date(nowMs)
  const time = `${pad(r.getHours())}:${pad(r.getMinutes())}`
  const today = r.getFullYear() === n.getFullYear() && r.getMonth() === n.getMonth() && r.getDate() === n.getDate()
  return today ? `Claude's limit resets at ${time}.` : `Claude's limit resets on ${DAYS[r.getDay()]} at ${time}.`
}

/** The first sentence of the rules' aside: why Claude did not answer, plainly. */
export const whyOf = (error: unknown, offline: boolean, nowMs: number): string => {
  if (offline) return 'The Mac is offline.'
  if (!(error instanceof BrainError)) return 'Claude did not answer.'
  switch (error.kind) {
    case 'timeout':
      return `Claude took more than ${BRAIN_TIMEOUT_MS / 1000} s.`
    case 'signedout':
      return 'Claude is signed out.'
    case 'malformed':
      return "Claude's answer did not fit."
    case 'limit':
      return error.resetsAt === undefined ? "Claude's limit is reached." : resetLine(error.resetsAt, nowMs)
    case 'other':
      return 'Claude did not answer.'
  }
}
