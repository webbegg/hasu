import { describe, expect, it } from 'vitest'
import { makeStore, type StoreBackend } from '../runtime/store'
import { LEGACY_NAME, LEGACY_PREFIX, migrateLocal, modernName } from './legacy'
import { dayKey, realDay, restore } from './live'

/** A localStorage stand-in. */
const local = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
    m,
  }
}

const legacy = (name: string) => `${LEGACY_PREFIX}${name}`

describe('data kept under the old name', () => {
  it('copies every old localStorage key to its new name, and keeps the old copy', () => {
    const l = local({ [legacy('day')]: 'd', [legacy('journal')]: '[]', [legacy('soundlab.v2')]: 's', 'other.app': 'x' })
    expect(migrateLocal(l)).toBe(3)
    expect(l.m.get('hasu.day')).toBe('d')
    expect(l.m.get('hasu.journal')).toBe('[]')
    expect(l.m.get('hasu.soundlab.v2')).toBe('s')
    expect(l.m.has('hasu.other.app')).toBe(false)
    expect(l.m.get(legacy('day'))).toBe('d')
  })

  it('does nothing once a new key exists, so it never overwrites newer data', () => {
    const l = local({ [legacy('day')]: 'old', [legacy('journal')]: '[]', 'hasu.day': 'new' })
    expect(migrateLocal(l)).toBe(0)
    expect(l.m.get('hasu.day')).toBe('new')
    expect(l.m.has('hasu.journal')).toBe(false)
  })

  it('does nothing when there is no old data', () => {
    const l = local({ 'other.app': 'x' })
    expect(migrateLocal(l)).toBe(0)
    expect([...l.m.keys()]).toEqual(['other.app'])
  })

  it('runs at store start: a plain browser reads the old data under the new keys', async () => {
    const s = makeStore(local({ [legacy('day')]: 'd', [legacy('mode')]: 'real' }))
    expect(await s.init()).toBe('local')
    expect(s.storage.getItem('hasu.day')).toBe('d')
    expect(s.storage.getItem('hasu.mode')).toBe('real')
  })

  it('runs at store start: an empty native store is filled with the new keys only', async () => {
    const db = new Map<string, string>()
    const imported: string[][] = []
    const backend: StoreBackend = {
      load: async () => [...db],
      set: async (k, v) => void db.set(k, v),
      remove: async (k) => void db.delete(k),
      import: async (entries) => {
        imported.push(entries.map(([k]) => k))
        for (const [k, v] of entries) db.set(k, v)
        return true
      },
    }
    const s = makeStore(local({ [legacy('day')]: 'd', [legacy('ideas')]: 'i' }))
    expect(await s.init(backend)).toBe('native')
    expect(imported).toEqual([['hasu.day', 'hasu.ideas']])
    expect(s.storage.getItem('hasu.ideas')).toBe('i')
  })

  it('maps the old name, as a message author or a sound family, to the new one', () => {
    expect(modernName(LEGACY_NAME)).toBe('hasu')
    expect(modernName('hasu')).toBe('hasu')
    expect(modernName('you')).toBe('you')
    expect(modernName('click')).toBe('click')
  })

  it('restores a saved day with its old messages written by Hasu', () => {
    const d = new Date(2026, 11, 1, 9, 0)
    const messages = [
      { id: 'a', at: 1, from: LEGACY_NAME, text: 'Good morning.' },
      { id: 'b', at: 2, from: 'you', text: 'Hi' },
      { id: 'c', at: 3, from: 'hasu', text: 'Hello.' },
    ]
    const raw = JSON.stringify({ v: 1, key: dayKey(d), state: { ...realDay(d), messages } })
    expect(restore(raw, d).messages.map((m) => m.from)).toEqual(['hasu', 'you', 'hasu'])
  })
})
