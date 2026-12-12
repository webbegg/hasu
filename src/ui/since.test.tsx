import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { currentBlock } from '../domain/selectors'
import { at } from '../domain/time'
import type { Card, Message, State } from '../domain/types'
import { historyOf, lastSeenAfter, sinceOf } from './since'
import { Stream } from './Stream'

/** S8: "Since 14:05" in History, above the first Hasu message you have not seen. In memory only. */

const none = () => {}
const post = (s: State, m: Omit<Message, 'at'> & { at?: number }): State => reduce(s, { type: 'post', message: { at: s.now, ...m } as Message })
const day = () => {
  let s = post(initialState(at('13:50')), { id: 'old', from: 'hasu', text: 'Product sync at 14:30.' })
  s = post({ ...s, now: at('14:05') }, { id: 'new', from: 'hasu', text: 'Pickup moved to 17:00.' })
  return post({ ...s, now: at('14:20') }, { id: 'newer', from: 'hasu', text: 'Water.' })
}

describe('sinceOf', () => {
  it('no line without lastSeen (after a reload)', () => {
    expect(sinceOf(day().messages, undefined)).toBeUndefined()
  })

  it('the first Hasu message after lastSeen, at its minute', () => {
    expect(sinceOf(day().messages, at('14:00'))).toEqual({ id: 'new', at: at('14:05') })
    // Two hidden periods: the later lastSeen wins, because only the latest is kept.
    expect(sinceOf(day().messages, at('14:10'))).toEqual({ id: 'newer', at: at('14:20') })
  })

  it('nothing newer gives nothing; your own newer message is never unseen (F102)', () => {
    expect(sinceOf(day().messages, at('14:30'))).toBeUndefined()
    const s = post({ ...day(), now: at('14:40') }, { id: 'u', from: 'you', text: 'coffee' })
    expect(sinceOf(s.messages, at('14:30'))).toBeUndefined()
  })

  it('a message held during focus is skipped while held and counts from its release minute', () => {
    const held = post({ ...day(), now: at('14:25') }, { id: 'h', from: 'hasu', text: 'Sam wrote.', held: true })
    expect(sinceOf(held.messages, at('14:21'))).toBeUndefined()
    // Arrived at 14:25, released at 15:00: it counts as new after 14:30.
    const out = { ...held, messages: held.messages.map((m) => (m.id === 'h' ? { ...m, held: false, released: true as const, shown: at('15:00') } : m)) }
    expect(sinceOf(out.messages, at('14:30'))).toEqual({ id: 'h', at: at('15:00') })
  })

  it('the open routine checklist the Now card shows is not in History, so the line never sits on it (F98)', () => {
    let s = initialState(at('14:00'))
    const block = s.blocks.find((b) => s.now < b.end)!
    s = { ...s, now: block.start }
    expect(currentBlock(s)?.id).toBe(block.id)
    const list = { kind: 'checklist', id: block.id, title: 'Open the day', items: [{ id: 'i', label: 'Water', done: false }], status: 'open' } as Card
    s = post(post(s, { id: 'cl', from: 'hasu', card: list }), { id: 'after', from: 'hasu', text: 'Next: focus.' })
    const lastSeen = block.start - 1
    expect(historyOf(s).map((m) => m.id)).not.toContain('cl')
    expect(sinceOf(historyOf(s), lastSeen)?.id).toBe('after')
  })
})

describe('lastSeenAfter: a day load forgets it (F110)', () => {
  it('kept while the day goes on; unset on a restart or the midnight reset', () => {
    const a = day()
    expect(lastSeenAfter(a, post(a, { id: 'x', from: 'hasu', text: 'More.' }), at('14:00'))).toBe(at('14:00'))
    expect(lastSeenAfter(a, initialState(at('07:00')), at('14:00'))).toBeUndefined()
    expect(lastSeenAfter(initialState(at('07:00')), a, at('14:00'))).toBe(at('14:00'))
  })
})

describe('the line in History', () => {
  it('"Since 14:05" sits right above the first unseen message, with no count', () => {
    const html = renderToStaticMarkup(<Stream state={day()} act={none} flash={null} onBack={none} since={{ id: 'new', at: at('14:05') }} />)
    expect(html).toContain('Since 14:05')
    expect(html.indexOf('Since 14:05')).toBeGreaterThan(html.indexOf('Product sync'))
    expect(html.indexOf('Since 14:05')).toBeLessThan(html.indexOf('Pickup moved'))
  })

  it('History builds its list with historyOf; App keeps lastSeen in memory', () => {
    const stream = readFileSync(new URL('./Stream.tsx', import.meta.url), 'utf8')
    expect(stream).toMatch(/const visible = historyOf\(state\)/)
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')
    expect(app).toMatch(/sinceOf\(historyOf\(/)
    expect(app).toMatch(/lastSeenAfter\(/)
    expect(app).not.toMatch(/localStorage[^\n]*lastSeen/)
  })
})
