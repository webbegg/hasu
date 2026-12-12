import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS as D } from './settings'
import { settingsSaid } from './said'

describe('Settings said in chat (T37): everything in the window can be said here', () => {
  it('appearance', () => {
    expect(settingsSaid('dark mode', D)).toEqual({ settings: { ...D, theme: 'dark' }, said: 'Appearance: dark.' })
    expect(settingsSaid('Light appearance.', D)).toEqual({ settings: { ...D, theme: 'light' }, said: 'Appearance: light.' })
    expect(settingsSaid('appearance system', { ...D, theme: 'dark' })).toEqual({ settings: D, said: 'Appearance follows the Mac.' })
    expect(settingsSaid('follow the system', { ...D, theme: 'dark' })?.settings?.theme).toBe('system')
  })

  it('open at login', () => {
    expect(settingsSaid('open at login', D)).toEqual({ login: true, said: 'Hasu opens when you log in to this Mac.' })
    expect(settingsSaid("don't start Hasu at login", D)).toEqual({ login: false, said: 'Hasu no longer opens when you log in.' })
  })

  it('a shortcut, in words or symbols', () => {
    expect(settingsSaid('open shortcut control option H', D)).toEqual({
      settings: { ...D, keys: { ...D.keys, open: 'Control+Alt+KeyH' } },
      said: 'Open Hasu is now ⌃ ⌥ H.',
    })
    expect(settingsSaid('set the pause shortcut to ⌘⇧9', D)?.settings?.keys.pause).toBe('Shift+Super+Digit9')
    expect(settingsSaid('pause tracking shortcut cmd shift space', D)?.settings?.keys.pause).toBe('Shift+Super+Space')
    expect(settingsSaid('notice back shortcut ctrl opt right', D)?.settings?.keys.noticeBack).toBe('Control+Alt+ArrowRight')
  })

  it('a shortcut another action has, or keys that cannot be one, change nothing and say why', () => {
    expect(settingsSaid('open shortcut control option p', D)).toEqual({ said: '⌃ ⌥ P is already Pause or resume tracking. Say other keys.' })
    expect(settingsSaid('open shortcut shift p', D)).toEqual({
      said: 'A shortcut needs Control, Option or Command, and one key, like "open shortcut control option H".',
    })
  })

  it('no shortcut, and the list', () => {
    expect(settingsSaid('no open shortcut', D)).toEqual({ settings: { ...D, keys: { ...D.keys, open: null } }, said: 'Open Hasu has no shortcut now.' })
    expect(settingsSaid('remove the notice do shortcut', D)?.settings?.keys.noticeDo).toBeNull()
    expect(settingsSaid('shortcuts', D)).toEqual({
      said: 'Open Hasu: ⌥ Space. Pause or resume tracking: ⌃ ⌥ P. Do it, from a notice: ⌃ ⌥ ↩. Send the notice back: ⌃ ⌥ →.',
    })
  })

  it('anything else is not a setting', () => {
    for (const t of ['open the PR', 'dark thoughts today', 'login to github', 'settings']) expect(settingsSaid(t, D)).toBeNull()
  })
})
