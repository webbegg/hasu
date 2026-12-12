import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { initialState } from '../domain/machine'
import { at } from '../domain/time'
import type { Idea, State } from '../domain/types'
import { brief, toSteps } from './wire'
import { evalOut } from './eval/paths'
import { compare, parseBaseline, type Baseline } from './eval/drift'
import { scoreCase, missesOf, totalOf, type EvalCase } from './eval/score'
import config from './eval/config.json'
import cases from './eval/cases.json'

/**
 * How often the real model sends an answer card, and only when it should.
 * Off by default: HASU_EVAL=1 pnpm vitest run src/brain/eval.live.test.ts
 */

const CARD = [
  'plan saturday with Nico, he wants the park and I need 1 hour to rest',
  'what is left for today?',
  'I have 3 ideas for the design tokens talk, help me pick one: colour scales, naming, theming in Figma',
  'what should I do after school pickup?',
]
const NO_CARD = ['remind me to call the dentist at 16:00', 'I finished the code review', 'move the focus block to 11:00', 'I feel stuck']

describe.skipIf(!process.env.HASU_EVAL)('answer cards, live', () => {
  it('sends a card for lists and choices, not for the rest', async () => {
    const { think } = await import('../../server/brain.ts')
    const s = initialState()
    let n = 0
    const rows: Record<string, unknown>[] = []
    for (const text of [...CARD, ...NO_CARD]) {
      try {
        const t = await think(text, brief(s, text))
        const steps = toSteps(t.wire, s, (p) => `${p}${n++}`, text)
        const card = steps?.find((x) => x.type === 'card')
        rows.push({ text, want: CARD.includes(text), card: !!card, ms: t.ms, detail: card })
      } catch (e) {
        rows.push({ text, want: CARD.includes(text), error: e instanceof Error ? e.message : String(e) })
      }
    }
    writeFileSync(evalOut('answer-eval.json', process.env.HASU_EVAL_OUT), JSON.stringify(rows, null, 2))
    expect(rows).toHaveLength(CARD.length + NO_CARD.length)
  }, 600_000)
})

/** A case's saved notes as today's ideas, so `notesFor` can put them in the brief (F133). */
const notesOf = (c: EvalCase, date: string): Idea[] =>
  (c.notes ?? []).map((n, i) => ({ id: `case-note-${i}`, date, text: n.text, kind: 'thought', topic: n.topic }))

/**
 * The offline-scored cases, live (S12, S14): each case is its own test, failing only on an error or a
 * timeout; the total against `config.json` and the baseline decides the run.
 * HASU_EVAL=1 pnpm vitest run src/brain/eval.live.test.ts (add HASU_EVAL_BASELINE=1 to write a new baseline).
 */
describe.skipIf(!process.env.HASU_EVAL)('eval cases, live', () => {
  const rows: { text: string; score: number; done?: boolean; misses?: string[]; ms?: number; error?: string }[] = []

  for (const c of cases as EvalCase[]) {
    it(c.text, async () => {
      // Counted as 0 until it answers, so an error or a timeout scores 0 (F138).
      const row: (typeof rows)[number] = { text: c.text, score: 0 }
      rows.push(row)
      try {
        const { think } = await import('../../server/brain.ts')
        const base = initialState()
        const s: State = { ...base, ideas: [...base.ideas, ...notesOf(c, base.date)] }
        const t = await think(c.text, brief(s, c.text))
        let n = 0
        const steps = toSteps(t.wire, s, (p) => `${p}${n++}`, c.text)
        Object.assign(row, { score: scoreCase(c, steps), misses: missesOf(c, steps), ms: t.ms, done: true })
      } catch (e) {
        row.error = e instanceof Error ? e.message : String(e)
        throw e
      }
    }, config.timeouts.case)
  }

  afterAll(() => {
    const total = totalOf(rows.map((r) => r.score))
    const file = evalOut('baseline.json')
    const baseline = existsSync(file) ? parseBaseline(readFileSync(file, 'utf8')) : null
    if (existsSync(file) && !baseline) console.log(`[eval] ${file} is unreadable, so it is ignored`)
    const writing = !!process.env.HASU_EVAL_BASELINE
    const result = compare(total, baseline, config, { baseline: writing })
    console.log(`[eval] ${result.line}`)
    writeFileSync(evalOut('cases-eval.json'), JSON.stringify({ total, line: result.line, rows }, null, 2))
    // A baseline only from a run that passed and where every case answered (F138).
    const whole = rows.length === cases.length && rows.every((r) => r.done)
    if (writing && result.ok && whole) writeFileSync(file, JSON.stringify({ total, at: new Date().toISOString().slice(0, 10) } satisfies Baseline))
    expect(result.ok, result.line).toBe(true)
  }, config.timeouts.run)
})

/** Today's signals in the brief (T40): does the model use them as facts, and leave out what did not help? */
describe.skipIf(!process.env.HASU_EVAL)('signals today, live', () => {
  it('answers from the signals with their times, without judging', async () => {
    const { think } = await import('../../server/brain.ts')
    const base = initialState(at('15:10'))
    const nudge = (id: string, minute: string, card: Record<string, unknown>) => ({
      id,
      at: at(minute),
      from: 'hasu' as const,
      card: { kind: 'nudge', id, why: '', ...card },
    })
    const s = {
      ...base,
      messages: [
        ...base.messages,
        nudge('n1', '10:45', { signal: 'break', action: 'stand', status: 'done', helped: true }),
        nudge('n2', '12:30', { signal: 'hyperfocus', action: 'walk', status: 'skipped' }),
        nudge('n3', '14:00', { signal: 'drift', action: 'restart', status: 'done', helped: false }),
      ],
    } as State
    const rows: Record<string, unknown>[] = []
    for (const text of ['how did my breaks go today?', 'I keep drifting to Slack, what should I try?']) {
      try {
        const t = await think(text, brief(s, text))
        const w = (t.wire ?? {}) as { say?: unknown; card?: unknown }
        rows.push({ text, say: w.say, card: w.card, ms: t.ms })
      } catch (e) {
        rows.push({ text, error: e instanceof Error ? e.message : String(e) })
      }
    }
    writeFileSync(evalOut('signals-eval.json', process.env.HASU_EVAL_SIGNALS_OUT), JSON.stringify(rows, null, 2))
    expect(rows).toHaveLength(2)
  }, 300_000)
})
