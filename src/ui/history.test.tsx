import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import type { Card, Message, State } from '../domain/types'
import { Dock } from './Dock'
import { Home } from './Home'
import { Stream } from './Stream'

/** History, Reply on a card, and an answer in the line slot (T42, S7). Static markup, no DOM. */

const none = () => {}
const post = (s: State, m: Omit<Message, 'at'>): State => reduce(s, { type: 'post', message: { at: s.now, ...m } as Message })
const answer: Card = { kind: 'answer', id: 'n', title: 'The RFC', rows: [{ text: 'In Notion, "Design tokens v2"' }], chips: [], status: 'open' }
const approval: Card = { kind: 'approval', id: 'a', service: 'slack', verb: 'Send', title: 'Reply to Sam', to: 'Sam', body: 'Hi', status: 'open' }
const home = (s: State) => renderToStaticMarkup(<Home state={s} act={none} stack={{ dismiss: none, undismiss: none, later: none, clear: none }} onSay={none} onHistory={none} onReply={none} keys={false} />)

describe('History (S7)', () => {
  it('is the day\'s transcript with Back to now; a card that still waits is one line there', () => {
    let s = post(initialState(at('10:40')), { id: 'm1', from: 'hasu', card: approval })
    s = reduce({ ...s, now: at('10:54') }, { type: 'send', id: 'u', text: 'Where is the RFC?' })
    const html = renderToStaticMarkup(<Stream state={s} act={none} flash={null} onBack={none} />)
    expect(html).toContain('Today')
    expect(html).toContain('Back to now')
    expect(html).toContain('Where is the RFC?')
    expect(html).toContain('Reply to Sam')
    expect(html).toContain('Waiting')
  })
})

describe('Reply on a card (S7)', () => {
  it('the top card offers Reply when its kind does; a nudge does not', () => {
    expect(home(post(initialState(at('10:40')), { id: 'm1', from: 'hasu', card: approval }))).toContain('>Reply</button>')
    const nudge: Card = { kind: 'nudge', id: 'g', signal: 'stuck', action: 'walk', why: 'x', status: 'open' }
    expect(home(post(initialState(at('10:40')), { id: 'm1', from: 'hasu', card: nudge }))).not.toContain('>Reply</button>')
  })

  it('the composer shows "About: <title>" with a way to drop it', () => {
    const html = renderToStaticMarkup(<Dock state={initialState(at('10:40'))} onSend={none} onUnpark={none} about="Reply to Sam" onDropAbout={none} />)
    expect(html).toContain('About: Reply to Sam')
    expect(html).toContain('aria-label="Not about this card"')
    expect(html).toContain('placeholder="Tell Hasu…"')
  })

  it('an answer to you comes back in the line slot as a card, with Reply', () => {
    let s = reduce(initialState(at('10:54')), { type: 'send', id: 'u', text: 'Where is the RFC?', regarding: 'a' })
    s = post(s, { id: 'r', from: 'hasu', card: answer, reply: true })
    const html = home(s)
    expect(html).toContain('In Notion, &quot;Design tokens v2&quot;')
    expect(html).toContain('Know')
    expect(html).toContain('>Reply</button>')
  })

  it('the T38 chips show under the line slot when it holds Hasu\'s last line', () => {
    let s = reduce(initialState(at('10:54')), { type: 'send', id: 'u', text: 'mute' })
    s = post(s, { id: 'r', from: 'hasu', text: 'Sounds off. Nothing plays now.', reply: true })
    expect(home(s)).toMatch(/role="group" aria-label="Replies"[\s\S]*Sounds on/)
  })
})
