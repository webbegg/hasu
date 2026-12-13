import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import type { Card, Message, State } from '../domain/types'
import { Home } from './Home'

/** The home renders `homeOf` (S6). Static markup, as the other ui tests do: no DOM environment. */

const none = () => {}
const stack = { dismiss: none, undismiss: none, later: none, clear: none }
const render = (s: State) => renderToStaticMarkup(<Home state={s} act={none} stack={stack} onSay={none} onHistory={none} onReply={none} keys={false} />)
const post = (s: State, m: Omit<Message, 'at'>): State => reduce(s, { type: 'post', message: { at: s.now, ...m } as Message })
const choice = (id: string): Card => ({ kind: 'choice', id, question: `Which ${id}?`, options: [{ id: 'a', label: 'A' }] })
const transition: Card = { kind: 'transition', id: 't', title: 'Leave for pickup', at: at('16:15'), breadcrumb: '', status: 'open' }

describe('the home (T42, S6)', () => {
  it('waiting: the top card whole with its header, the waiting line, Dismiss and Later', () => {
    let s = post(initialState(at('10:50')), { id: 'm1', from: 'hasu', card: choice('c1') })
    s = post(s, { id: 'm2', from: 'hasu', card: choice('c2') })
    s = post(s, { id: 'm3', from: 'hasu', card: transition })
    const html = render(s)
    expect(html).toMatch(/data-intent="do">Do<\/span> · Hasu · 10:50<\/span>/)
    expect(html).toContain('Leave for pickup')
    expect(html).toContain('Leave at 16:15.')
    expect(html).toContain('2 more waiting')
    expect(html).toContain('Dismiss')
    expect(html).toContain('Later · ')
    expect(html).not.toContain('Nothing needs you.')
    expect(html).toContain('History ›')
  })

  it('empty: "Nothing needs you." and the next block', () => {
    const html = render(initialState(at('10:50')))
    expect(html).toContain('Nothing needs you.')
    expect(html).toContain('Next: Product sync at 11:30.')
    expect(html).not.toContain('Earlier today')
  })

  it('the line slot shows Hasu\'s newest line with its time; handled cards are counted', () => {
    let s = post(initialState(at('10:50')), { id: 'l', from: 'hasu', text: 'Product sync at 11:30. One question is ready for it.' })
    s = post(s, { id: 'm1', from: 'hasu', card: choice('c1') })
    s = reduce(s, { type: 'card', cardId: 'c1', action: { type: 'choose', optionId: 'a' } })
    const html = render(s)
    expect(html).toContain('Product sync at 11:30. One question is ready for it.')
    expect(html).toContain('10:50')
    expect(html).toContain('Earlier today: 1 handled')
  })

  it('a waiting card (or "Nothing needs you.") and an answer card share one scroll view, so they stack and never overlap', () => {
    // Layout is not computed in static markup, so this checks the structure the CSS relies on: the deck and
    // the line slot are both inside the home's one scroll area, which grows with them instead of the deck
    // spilling over the slot (the overlap bug).
    const answer = (s: State): State =>
      post(s, { id: 'ans', from: 'hasu', card: { kind: 'answer', id: 'ans', title: 'Saturday with Nico', rows: [{ text: 'Park' }], chips: [], status: 'open' } })
    const waiting = answer(post(initialState(at('10:50')), { id: 'm1', from: 'hasu', card: choice('c1') }))
    const empty = answer(initialState(at('10:50')))
    for (const s of [waiting, empty]) {
      const html = render(s)
      const view = html.match(/<div class="scroll-view home-view"[^>]*>([\s\S]*)<\/div><div class="scroll-thumb"/)?.[1] ?? ''
      expect(view).toContain('aria-label="What waits"')
      expect(view).toContain('class="home-foot"')
      expect(view).toContain('Saturday with Nico')
    }
  })

  it('after a focus block, the "Block done" line opens what waited in History', () => {
    let s = reduce(initialState(at('12:00')), { type: 'focusStart', blockId: 'focus2' })
    s = post(s, { id: 'b', from: 'hasu', card: { kind: 'brief', id: 'b', title: 'Notes', at: at('13:30'), points: [], status: 'open' } })
    s = reduce({ ...s, now: at('13:00') }, { type: 'focusEnd' })
    s = post(s, { id: 'done', from: 'hasu', text: 'Block done.' })
    // The released brief came before the line in the stream only if the line was posted first.
    const html = render({ ...s, messages: [...s.messages.filter((m) => m.id === 'done'), ...s.messages.filter((m) => m.id !== 'done')] })
    expect(html).toContain('Block done.')
    expect(html).toContain('Open ›')
  })
})
