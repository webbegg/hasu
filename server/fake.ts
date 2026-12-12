import { FAKE_MODES, type FakeMode } from '../src/brain/fake-modes.ts'
import { BrainFailure, errorBody } from './errors.ts'

/**
 * A fake brain for `pnpm dev` (S17): with HASU_BRAIN_FAKE=1, the `x-hasu-fake` header picks
 * an answer and no Agent SDK call is made. Without the variable the header is ignored.
 */
export const fakeMode = (header: unknown, env: Record<string, string | undefined>): FakeMode | null => {
  if (env.HASU_BRAIN_FAKE !== '1') return null
  const v = Array.isArray(header) ? header[0] : header
  return (FAKE_MODES as readonly unknown[]).includes(v) ? (v as FakeMode) : null
}

/** What the plugin sends, and after how long; `delayMs: null` never answers. */
export type FakeReply = { status: number; body: unknown; delayMs: number | null }

const OK = { wire: { say: 'Fake brain answer.', ops: [] }, ms: 0 }

export const fakeReply = (mode: FakeMode, nowMs: number): FakeReply => {
  switch (mode) {
    case 'ok':
      return { status: 200, body: OK, delayMs: 0 }
    case 'slow':
      return { status: 200, body: OK, delayMs: 12_000 }
    case 'hang':
      return { status: 200, body: null, delayMs: null }
    case 'malformed':
      return { status: 200, body: { wire: 'not the wire', ms: 0 }, delayMs: 0 }
    case 'limit':
      return { status: 502, body: errorBody(new BrainFailure('Fake brain: usage limit.', { kind: 'limit', resetsAt: nowMs + 3_600_000 })), delayMs: 0 }
    case 'signedout':
      return { status: 502, body: errorBody(new BrainFailure('Fake brain: signed out.', { kind: 'signedout' })), delayMs: 0 }
  }
}
