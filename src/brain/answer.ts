import type { Card } from '../domain/types.ts'

/**
 * The one card the model may compose: a few rows, one fact line, a few chips.
 * The idea kept from the A2UI trial (docs/research/a2ui.md), in Hasu's own format:
 * the model fills plain fields, Hasu checks them and draws the card itself.
 */

export type AnswerCard = Extract<Card, { kind: 'answer' }>

export const LIMITS = { rows: 6, chips: 4, text: 80 } as const

export const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  description: 'Optional. A small card under "say", only when the answer is 3 or more things, or options to pick from.',
  properties: {
    title: { type: 'string', description: 'A short title, such as "Saturday with Nico".' },
    rows: {
      type: 'array',
      maxItems: LIMITS.rows,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: { text: { type: 'string' }, meta: { type: 'string', description: 'A time or a short count, such as "10:00".' } },
      },
    },
    note: { type: 'string', description: 'One fact from the user\'s own days or notes, if one applies.' },
    chips: { type: 'array', maxItems: LIMITS.chips, items: { type: 'string' }, description: 'Taps the user can send back as their next message, such as one per option.' },
  },
} as const

const clean = (v: unknown, max: number = LIMITS.text): string => (typeof v === 'string' ? v.replace(/!+/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')

/** Model output in, a checked card out. `null` means "nothing worth a card". */
export const answerCard = (raw: unknown, id: string): AnswerCard | null => {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { title?: unknown; rows?: unknown; note?: unknown; chips?: unknown }
  const rows = (Array.isArray(r.rows) ? r.rows : [])
    .map((x) => (x && typeof x === 'object' ? { text: clean((x as { text?: unknown }).text), meta: clean((x as { meta?: unknown }).meta, 16) } : { text: '', meta: '' }))
    .filter((x) => x.text)
    .slice(0, LIMITS.rows)
    .map((x) => (x.meta ? x : { text: x.text }))
  const chips = (Array.isArray(r.chips) ? r.chips : []).map((c) => clean(c, 32)).filter(Boolean).slice(0, LIMITS.chips)
  if (rows.length < 2 && chips.length < 2) return null
  const title = clean(r.title, 48)
  const note = clean(r.note, 160)
  return { kind: 'answer', id, status: 'open', ...(title ? { title } : {}), rows, ...(note ? { note } : {}), chips }
}
