import type { Card, CardAction } from '../domain/types'
import { play, type Mix } from './engine'
import { RECIPES, type ActionId, type FamilyId } from './recipes'

/** Picked in the sound lab on 2026-11-29: Tactile for every action. */
export const HASU_SOUNDS: Record<ActionId, FamilyId> = {
  tick: 'click',
  send: 'click',
  park: 'click',
  routine: 'click',
  close: 'click',
}
export const HASU_MIX: Mix = { volume: 0.8, pitch: 0, softness: 6000 }

const isOpen = (c: Card) => ('status' in c ? c.status === 'open' : 'chosen' in c ? c.chosen === undefined : false)

/**
 * The sound for a tap on a card, or null. Only progress sounds: yes, done, close.
 * No, skip, cancel and unchecking stay silent.
 */
export function soundFor(card: Card | undefined, a: CardAction): ActionId | null {
  if (!card || !isOpen(card)) return null
  switch (a.type) {
    case 'pick':
    case 'more':
      return 'tick'
    case 'toggle': {
      if (card.kind === 'wins') return card.habits.find((h) => h.id === a.itemId)?.on === false ? 'tick' : null
      if (card.kind !== 'checklist') return null
      const item = card.items.find((i) => i.id === a.itemId)
      if (!item || item.done) return null
      return card.items.every((i) => i.done || i.id === a.itemId) ? 'routine' : 'tick'
    }
    case 'approve':
    case 'save':
    case 'read':
    case 'accept':
    case 'choose':
      return 'send'
    case 'close':
      return 'close'
    default:
      return null
  }
}

export function playSound(id: ActionId) {
  play(RECIPES[HASU_SOUNDS[id]][id], HASU_MIX)
}
