import { describe, expect, it } from 'vitest'
import { initialState, reduce } from '../domain/machine'
import type { Card } from '../domain/types'
import { reply } from '../mock/assistant'
import { HASU_SOUNDS, soundFor } from './hasu'

const list = (done: boolean[]): Card => ({
  kind: 'checklist',
  id: 'c',
  title: 'Morning routine',
  due: 0,
  status: 'open',
  items: done.map((d, i) => ({ id: `i${i}`, label: `Item ${i}`, done: d })),
})

describe('which of your taps make a sound', () => {
  it('uses your picked set: Tactile for everything', () => {
    expect(Object.values(HASU_SOUNDS)).toEqual(['click', 'click', 'click', 'click', 'click'])
  })

  it('checking an item ticks; checking the last one finishes the routine; unchecking is silent', () => {
    expect(soundFor(list([false, false]), { type: 'toggle', itemId: 'i0' })).toBe('tick')
    expect(soundFor(list([true, false]), { type: 'toggle', itemId: 'i1' })).toBe('routine')
    expect(soundFor(list([true, false]), { type: 'toggle', itemId: 'i0' })).toBeNull()
  })

  it('saying yes sounds; saying no stays silent', () => {
    const approval: Card = { kind: 'approval', id: 'a', service: 'slack', verb: 'Send', title: 't', to: 'x', body: 'b', status: 'open' }
    expect(soundFor(approval, { type: 'approve' })).toBe('send')
    expect(soundFor(approval, { type: 'cancel' })).toBeNull()
    const transition: Card = { kind: 'transition', id: 't', title: 't', at: 0, breadcrumb: 'b', status: 'open' }
    expect(soundFor(transition, { type: 'save' })).toBe('send')
    expect(soundFor(transition, { type: 'skip' })).toBeNull()
  })

  it('closing the day is the big one', () => {
    const wins: Card = { kind: 'wins', id: 'w', wins: [], parked: [], tomorrow: '', habits: [], status: 'open' }
    expect(soundFor(wins, { type: 'close' })).toBe('close')
  })

  it('a settled card makes no sound', () => {
    const sent: Card = { kind: 'approval', id: 'a', service: 'slack', verb: 'Send', title: 't', to: 'x', body: 'b', status: 'sent' }
    expect(soundFor(sent, { type: 'approve' })).toBeNull()
    expect(soundFor(undefined, { type: 'approve' })).toBeNull()
  })
})

describe('muting is a chat convention, not a setting', () => {
  it('sounds are on by default and the reducer switches them', () => {
    const s = initialState()
    expect(s.sound).toBe(true)
    expect(reduce(s, { type: 'sound', on: false }).sound).toBe(false)
  })

  it('"mute" and "sounds on" switch them and say so', () => {
    const s = initialState()
    const off = reply('mute', s)
    expect(off).toContainEqual({ type: 'do', action: { type: 'sound', on: false } })
    expect(reply('sounds on', s)).toContainEqual({ type: 'do', action: { type: 'sound', on: true } })
  })
})
