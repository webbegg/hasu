import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { homeKey } from '../domain/inbox'
import type { Card } from '../domain/types'
import { CardView } from './Cards'
import { choiceKey, focusAfterLeave, focusAfterSettle, HANDOFF_MS, inCardKeys } from './keys'

/** S7: the card keyboard on the home. */

const k = (key: string, o: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; repeat?: boolean } = {}) => ({ key, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...o })
const choice = { kind: 'choice', id: 'c', question: 'Which first?', options: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }, { id: 'z', label: 'Z' }] } as Card
const approval = { kind: 'approval', id: 'a', title: 'Reply to Sam', body: 'Sure.', status: 'open' } as Card

describe('choiceKey', () => {
  it('arrows move and wrap at both ends (F103)', () => {
    expect(choiceKey(k('ArrowDown'), 0, 3, true)).toEqual({ move: 1 })
    expect(choiceKey(k('ArrowRight'), 1, 3, true)).toEqual({ move: 2 })
    expect(choiceKey(k('ArrowDown'), 2, 3, true)).toEqual({ move: 0 })
    expect(choiceKey(k('ArrowUp'), 0, 3, true)).toEqual({ move: 2 })
    expect(choiceKey(k('ArrowLeft'), 1, 3, true)).toEqual({ move: 0 })
  })

  it('Home and End go to the first and last', () => {
    expect(choiceKey(k('Home'), 2, 3, true)).toEqual({ move: 0 })
    expect(choiceKey(k('End'), 0, 3, true)).toEqual({ move: 2 })
  })

  it('a, b, c pick, case-insensitive, only inside the card and only for a choice that exists (F96)', () => {
    expect(choiceKey(k('a'), 2, 3, true)).toEqual({ pick: 0 })
    expect(choiceKey(k('c'), 0, 3, true)).toEqual({ pick: 2 })
    expect(choiceKey(k('d'), 0, 3, true)).toBeNull()
    expect(choiceKey(k('a'), 0, 3, false)).toBeNull()
  })

  it('a modifier or a held key does nothing; Shift+A is not A', () => {
    expect(choiceKey(k('A', { shiftKey: true }), 0, 3, true)).toBeNull()
    expect(choiceKey(k('ArrowDown', { metaKey: true }), 0, 3, true)).toBeNull()
    expect(choiceKey(k('ArrowDown', { repeat: true }), 0, 3, true)).toBeNull()
  })
})

describe('homeKey and inCardKeys: an arrow in a choice never dismisses (F89)', () => {
  it('inside a card, the home arrows do nothing', () => {
    expect(homeKey(k('ArrowLeft'), approval, true)).toBeNull()
    expect(homeKey(k('ArrowRight'), approval, true)).toBeNull()
    expect(homeKey(k('ArrowLeft'), approval, false)).toBe('dismiss')
  })

  it('inCardKeys reads the closest [data-card-keys]', () => {
    expect(inCardKeys({ closest: (s: string) => (s === '[data-card-keys]' ? {} : null) })).toBe(true)
    expect(inCardKeys({ closest: () => null })).toBe(false)
    expect(inCardKeys(null)).toBe(false)
    expect(inCardKeys({})).toBe(false)
  })
})

describe('focusAfterSettle (F95)', () => {
  it('the deck when another card waits, choice or not; else the composer', () => {
    expect(focusAfterSettle(approval)).toBe('deck')
    expect(focusAfterSettle(choice)).toBe('deck')
    expect(focusAfterSettle(undefined)).toBe('composer')
  })
})

describe('focusAfterLeave: focus follows only your own action, at once (review R3-002)', () => {
  const was = { id: 'a', at: 1000 }
  it('nothing of yours pending, nothing moves', () => {
    expect(focusAfterLeave(null, approval, 1100)).toBeNull()
  })

  it('the card you acted on is still on top (a next step): nothing moves', () => {
    expect(focusAfterLeave(was, approval, 1100)).toBeNull()
  })

  it('it left: the deck when another waits, else the composer', () => {
    expect(focusAfterLeave(was, choice, 1100)).toBe('deck')
    expect(focusAfterLeave(was, undefined, 1100)).toBe('composer')
  })

  it('it left much later, by time, while you were elsewhere: nothing moves', () => {
    expect(focusAfterLeave(was, choice, 1000 + HANDOFF_MS + 1)).toBeNull()
    expect(focusAfterLeave(was, undefined, 1000 + HANDOFF_MS + 1)).toBeNull()
  })
})

describe('the markup', () => {
  it('a choice is a labelled group with one tab stop', () => {
    const html = renderToStaticMarkup(createElement(CardView, { card: choice, act: () => {}, now: 600 }))
    expect(html).toMatch(/role="group"/)
    expect(html).toMatch(/data-card-keys/)
    const label = html.match(/aria-labelledby="([^"]+)"/)?.[1]
    expect(label).toBeTruthy()
    expect(html).toContain(`id="${label}"`)
    expect(html.match(/tabindex="0"/g)?.length).toBe(1)
    expect(html.match(/tabindex="-1"/g)?.length).toBe(2)
  })

  it('the Deck and the App go through the rules (F108)', () => {
    const deck = readFileSync(new URL('./GoThrough.tsx', import.meta.url), 'utf8')
    expect(deck).toMatch(/homeKey\(e, top, inCardKeys\(e\.target\)\)/)
    expect(deck).toMatch(/focusAfterLeave\(/)
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')
    const handler = app.slice(app.indexOf('const onKey'))
    expect(handler.indexOf('inCardKeys(')).toBeGreaterThan(0)
    expect(handler.indexOf('inCardKeys(')).toBeLessThan(handler.indexOf("e.key === 'f'"))
  })
})
