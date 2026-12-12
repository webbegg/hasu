import { afterEach, describe, expect, it, vi } from 'vitest'
import { asksForNotifications, asPayload, browserNotifies, browserNotifiesHere, inMacApp, noticeKey, noticeMove, SETTLE_MS, stillToHandle, UNKNOWN, type NoticePayload } from './notice'

const p: NoticePayload = { id: 'a', at: 900, text: 'Leave now.', now: 905, sound: true }

describe('a system notification, in a browser tab only', () => {
  const tab = { text: 'Leave now.', real: true, hidden: true, permission: 'granted' as const, tauri: false }
  it('comes for an urgent line on a real day while the tab is in the background', () => {
    expect(browserNotifies(tab)).toBe(true)
    expect(browserNotifies({ ...tab, hidden: false })).toBe(false)
    expect(browserNotifies({ ...tab, real: false })).toBe(false)
    expect(browserNotifies({ ...tab, permission: 'default' })).toBe(false)
    expect(browserNotifies({ ...tab, text: undefined })).toBe(false)
  })
  it('never in the Mac app: its own notice comes instead, so never both', () => {
    expect(browserNotifies({ ...tab, tauri: true })).toBe(false)
  })

  describe('in this window', () => {
    afterEach(() => vi.unstubAllGlobals())
    const tabInBackground = (permission: string) => {
      vi.stubGlobal('document', { hidden: true })
      vi.stubGlobal('Notification', { permission })
    }

    it('a background tab with permission notifies; the Mac app (window.__TAURI__) does not', () => {
      tabInBackground('granted')
      expect(inMacApp()).toBe(false)
      expect(browserNotifiesHere('Leave now.', true)).toBe(true)
      vi.stubGlobal('__TAURI__', {})
      expect(inMacApp()).toBe(true)
      expect(browserNotifiesHere('Leave now.', true)).toBe(false)
    })

    it('asks for permission once on a real day in a browser, never in the Mac app', () => {
      tabInBackground('default')
      expect(asksForNotifications(true)).toBe(true)
      expect(asksForNotifications(false)).toBe(false)
      vi.stubGlobal('__TAURI__', {})
      expect(asksForNotifications(true)).toBe(false)
      vi.unstubAllGlobals()
      tabInBackground('granted')
      expect(asksForNotifications(true)).toBe(false)
    })
  })
})

describe('the notice, from the hidden panel (T31)', () => {
  it('shows what to notice while the panel is closed, and sends it again when it changes', () => {
    expect(noticeMove({ next: p, visible: false, sent: undefined })).toEqual({ do: 'show', payload: p })
    expect(noticeMove({ next: p, visible: false, sent: JSON.stringify(p) })).toEqual({ do: 'none' })
    const later = { ...p, now: 906 }
    expect(noticeMove({ next: later, visible: false, sent: JSON.stringify(p) })).toEqual({ do: 'show', payload: later })
  })

  it('with the panel open it is seen there: handled, and nothing comes', () => {
    expect(noticeMove({ next: p, visible: true, sent: undefined })).toEqual({ do: 'seen', id: 'a' })
  })

  it('once nothing is left to notice, the one on screen goes', () => {
    expect(noticeMove({ next: undefined, visible: false, sent: JSON.stringify(p) })).toEqual({ do: 'hide' })
    expect(noticeMove({ next: undefined, visible: false, sent: undefined })).toEqual({ do: 'none' })
  })

  it('after a reload of the panel it does not know what is on screen: with nothing to notice, it hides', () => {
    expect(noticeMove({ next: undefined, visible: false, sent: UNKNOWN })).toEqual({ do: 'hide' })
    expect(noticeMove({ next: p, visible: false, sent: UNKNOWN })).toEqual({ do: 'show', payload: p })
  })

  it('a tap from the notice counts once, and only for a message still to handle', () => {
    const s = { messages: [{ id: 'a', at: 900, from: 'hasu' as const, urgent: true, text: 'Leave now.' }] }
    expect(stillToHandle(s, 'a')).toBe(true)
    expect(stillToHandle({ messages: [{ ...s.messages[0], noticed: true }] }, 'a')).toBe(false)
    expect(stillToHandle(s, 'gone')).toBe(false)
  })

  it('the notice page takes only the fields it draws', () => {
    expect(asPayload({ ...p, extra: 'x' })).toEqual(p)
    expect(asPayload({ id: 'a' })).toBeNull()
    expect(asPayload(null)).toBeNull()
    expect(asPayload({ id: 'a', at: 1, now: 2, sound: false, card: 'nope' })).toBeNull()
  })
})

describe('the notice keys (T34)', () => {
  it('a key pressed for the message before does not answer one that just came: 0.7 s to see it changed', () => {
    expect(SETTLE_MS).toBe(700)
    expect(noticeKey('do', 0)).toBeNull()
    expect(noticeKey('do', 699)).toBeNull()
    expect(noticeKey('do', 700)).toBe('press')
  })

  it('sending it back is never held: it still waits in Hasu', () => {
    expect(noticeKey('back', 0)).toBe('away')
    expect(noticeKey('back', 5000)).toBe('away')
  })

  it('anything else does nothing', () => {
    expect(noticeKey('other', 5000)).toBeNull()
    expect(noticeKey(undefined, 5000)).toBeNull()
  })
})
