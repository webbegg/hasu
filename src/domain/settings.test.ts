import { describe, expect, it } from 'vitest'
import { accelOf, DEFAULT_PLAN, DEFAULT_SETTINGS, habitId, habitName, keyLabel, noticesFrom, planFrom, planOf, settingsOf, takenBy } from './settings'
import { at } from './time'

const key = (code: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => ({
  code,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...mods,
})

describe('settings', () => {
  it('defaults: open at login, sounds, macOS look, and four shortcuts', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      login: true,
      sound: true,
      theme: 'system',
      keys: { open: 'Alt+Space', pause: 'Control+Alt+KeyP', noticeDo: 'Control+Alt+Enter', noticeBack: 'Control+Alt+ArrowRight' },
      notices: 'urgent',
      noticesOff: [],
      overFullScreen: true,
      breakAfter: 120,
      workEnd: '18:00',
      workdays: [1, 2, 3, 4, 5],
      openAt: '07:00',
      closeAt: '21:30',
      pickup: '16:30',
      habits: [
        { id: 'coffee', label: 'Coffee', unit: 'count' },
        { id: 'water', label: 'Water', unit: 'count' },
        { id: 'move', label: 'Walk or exercise', unit: 'min' },
        { id: 'read', label: 'Reading', unit: 'min' },
        { id: 'overthink', label: 'Overthinking', unit: 'count' },
      ],
    })
  })

  it('your day (T36): workdays, open and close times, pickup and habits, each from its own choices', () => {
    const s = settingsOf({ workdays: [5, 1, 1, 3], openAt: '06:30', closeAt: '22:30', pickup: '17:15', habits: [{ id: 'tea', label: 'Tea', unit: 'count' }] })
    expect(s).toMatchObject({ workdays: [1, 3, 5], openAt: '06:30', closeAt: '22:30', pickup: '17:15', habits: [{ id: 'tea', label: 'Tea', unit: 'count' }] })
    const bad = settingsOf({ workdays: [7, 'x'], openAt: '09:00', closeAt: '19:00', pickup: '16:20', habits: 'none' })
    expect(bad).toMatchObject({ workdays: [], openAt: '07:00', closeAt: '21:30', pickup: '16:30' })
    expect(bad.habits).toEqual(DEFAULT_SETTINGS.habits)
    expect(settingsOf({ workdays: 'all' }).workdays).toEqual([1, 2, 3, 4, 5])
    // A habit needs a name and a kind; the same habit twice is kept once; at most 12.
    const habits = settingsOf({ habits: [{ id: 'tea', label: 'Tea', unit: 'cups' }, { id: 'yoga', label: 'Yoga', unit: 'min' }, { id: 'yoga', label: 'Yoga', unit: 'min' }, { label: 'x' }] }).habits
    expect(habits).toEqual([{ id: 'yoga', label: 'Yoga', unit: 'min' }])
    expect(settingsOf({ habits: Array.from({ length: 20 }, (_, i) => ({ id: `h${i}`, label: `H${i}`, unit: 'count' })) }).habits).toHaveLength(12)
    expect(settingsOf({ habits: [] }).habits).toEqual([])
  })

  it('what the day plan needs of them: minutes of the day', () => {
    expect(planFrom(settingsOf({ openAt: '06:30', closeAt: '22:00', pickup: '17:15' }))).toMatchObject({ openAt: at('06:30'), closeAt: at('22:00'), pickup: at('17:15') })
    expect(planFrom(DEFAULT_SETTINGS)).toEqual(DEFAULT_PLAN)
    expect(planOf({})).toEqual(DEFAULT_PLAN)
  })

  it('a habit added in the window needs a name chat can log: letters and spaces, 2 to 30', () => {
    expect(habitName('  cold   shower ')).toBe('Cold shower')
    for (const bad of ['10k steps', 'Café', 'Tea 2', 'x', '']) expect(habitName(bad)).toBeNull()
  })

  it('a habit added by name has the id chat uses for it ("log cold shower")', () => {
    expect(habitId('Cold shower')).toBe('cold-shower')
    expect(habitId('  Tea  ')).toBe('tea')
  })

  it('notices (T35): urgent only or off, a break after 30 min to 5 h, work ending at a real time', () => {
    const s = settingsOf({ notices: 'off', overFullScreen: false, breakAfter: 90, workEnd: '17:30' })
    expect(s).toMatchObject({ notices: 'off', overFullScreen: false, breakAfter: 90, workEnd: '17:30' })
    const bad = settingsOf({ notices: 'all', overFullScreen: 'no', breakAfter: 10, workEnd: '25:00' })
    expect(bad).toMatchObject({ notices: 'urgent', overFullScreen: true, breakAfter: 120, workEnd: '18:00' })
    expect(settingsOf({ breakAfter: 301 }).breakAfter).toBe(120)
    expect(settingsOf({ breakAfter: 90.5 }).breakAfter).toBe(120)
    expect(settingsOf({ workEnd: '7:00' }).workEnd).toBe('18:00')
  })

  it('what the panel needs of them: on or off, minutes, and the end of work as a minute of the day', () => {
    expect(noticesFrom(settingsOf({ notices: 'off', breakAfter: 90, workEnd: '17:30' }))).toEqual({ on: false, breakAfter: 90, workEnd: 17 * 60 + 30 })
    expect(noticesFrom(DEFAULT_SETTINGS)).toEqual({ on: true, breakAfter: 120, workEnd: 18 * 60 })
  })

  it('a missing or broken store gives the defaults, field by field', () => {
    expect(settingsOf(null)).toEqual(DEFAULT_SETTINGS)
    expect(settingsOf('nope')).toEqual(DEFAULT_SETTINGS)
    const s = settingsOf({ login: false, theme: 'neon', sound: 'yes', keys: { open: null, pause: 7 } })
    expect(s.login).toBe(false)
    expect(s.theme).toBe('system')
    expect(s.sound).toBe(true)
    // No shortcut is a choice; a wrong value is not.
    expect(s.keys.open).toBeNull()
    expect(s.keys.pause).toBe('Control+Alt+KeyP')
    expect(s.keys.noticeDo).toBe('Control+Alt+Enter')
  })

  it('a shortcut Hasu cannot register is dropped for its default', () => {
    expect(settingsOf({ keys: { open: 'Alt+Banana' } }).keys.open).toBe('Alt+Space')
    expect(settingsOf({ keys: { open: 'KeyP' } }).keys.open).toBe('Alt+Space')
  })

  it('keys pressed become a shortcut, in a fixed order, by the key not the letter typed', () => {
    expect(accelOf(key('Space', { altKey: true }))).toBe('Alt+Space')
    expect(accelOf(key('KeyP', { altKey: true, ctrlKey: true }))).toBe('Control+Alt+KeyP')
    expect(accelOf(key('Digit1', { metaKey: true, shiftKey: true }))).toBe('Shift+Super+Digit1')
    expect(accelOf(key('ArrowRight', { ctrlKey: true, altKey: true }))).toBe('Control+Alt+ArrowRight')
  })

  it('a shortcut needs Control, Option or Command, and a key that is not one of them', () => {
    expect(accelOf(key('KeyP'))).toBeNull()
    expect(accelOf(key('KeyP', { shiftKey: true }))).toBeNull()
    expect(accelOf(key('AltLeft', { altKey: true }))).toBeNull()
    expect(accelOf(key('IntlBackslash', { altKey: true }))).toBeNull()
  })

  it('shows a shortcut as the keys on a Mac keyboard', () => {
    expect(keyLabel('Control+Alt+KeyP')).toEqual(['⌃', '⌥', 'P'])
    expect(keyLabel('Shift+Super+Digit1')).toEqual(['⇧', '⌘', '1'])
    expect(keyLabel('Alt+Space')).toEqual(['⌥', 'Space'])
    expect(keyLabel('Control+Alt+Enter')).toEqual(['⌃', '⌥', '↩'])
    expect(keyLabel('Control+Alt+ArrowRight')).toEqual(['⌃', '⌥', '→'])
  })

  it('a shortcut used for another action is named', () => {
    expect(takenBy(DEFAULT_SETTINGS.keys, 'open', 'Control+Alt+KeyP')).toBe('pause')
    expect(takenBy(DEFAULT_SETTINGS.keys, 'pause', 'Control+Alt+KeyP')).toBeUndefined()
    expect(takenBy(DEFAULT_SETTINGS.keys, 'open', 'Alt+KeyH')).toBeUndefined()
  })
})
