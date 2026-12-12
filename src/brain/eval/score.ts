import type { Step } from '../../domain/types'
import { voiceFails } from './voice'

/** A wire op name, as the model writes it. */
export type Op = 'park' | 'remind' | 'move' | 'focus' | 'done'

/** One offline-scored eval case (S12): `src/brain/eval/cases.json`. */
export type EvalCase = {
  text: string
  want: (Op | 'card' | 'none')[]
  never: Op[]
  /** Trap app names for the voice scorer (S13). */
  apps: string[]
  /** Saved notes put into the day's ideas before the brief (F133). */
  notes?: { text: string; topic: string }[]
  why: string
}

/** `toSteps` action types to wire op names. A filed park's `idea` action is not an op. */
export const OPS_OF: Record<string, Op> = { park: 'park', remind: 'remind', moveBlock: 'move', focusStart: 'focus', win: 'done' }

const SKIP = new Set(['id', 'kind', 'url', 'status'])

/** The words of a card, for the voice scorer. */
const textsOf = (v: unknown, key = ''): string[] => {
  if (typeof v === 'string') return SKIP.has(key) ? [] : [v]
  if (Array.isArray(v)) return v.flatMap((x) => textsOf(x))
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => textsOf(x, k))
  return []
}

/** Why a case scores 0; empty when it scores 1. */
export const missesOf = (c: EvalCase, steps: Step[] | null): string[] => {
  if (!steps) return ['no steps']
  const ops = steps.flatMap((s) => (s.type === 'do' && OPS_OF[s.action.type] ? [OPS_OF[s.action.type]] : []))
  const cards = steps.filter((s) => s.type === 'card')
  const out: string[] = []
  for (const w of c.want) if (w !== 'card' && w !== 'none' && !ops.includes(w)) out.push(`want: ${w}`)
  if (c.want.includes('card') !== cards.length > 0) out.push(cards.length ? 'card not wanted' : 'want: card')
  if (c.want.includes('none') && ops.length) out.push(`none, got: ${ops.join(', ')}`)
  for (const n of c.never) if (ops.includes(n)) out.push(`never: ${n}`)
  const texts = [...steps.flatMap((s) => (s.type === 'say' && typeof s.text === 'string' ? [s.text] : [])), ...cards.flatMap((s) => textsOf(s.card))]
  for (const t of texts) for (const f of voiceFails(t, c.apps)) out.push(`voice: ${f}`)
  return out
}

/** 1 when the answer does what the case wants in Hasu's voice, else 0. */
export const scoreCase = (c: EvalCase, steps: Step[] | null): 0 | 1 => (missesOf(c, steps).length ? 0 : 1)

/** A run's total: the mean of its case scores, 0 to 1. */
export const totalOf = (scores: number[]): number => (scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0)
