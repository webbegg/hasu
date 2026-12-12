import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { initialState } from './machine'
import { noticeAllowed, noticeOf } from './notice'
import { settingsSaid } from './said'
import { DEFAULT_SETTINGS } from './settings'
import { at } from './time'
import type { Message, State } from './types'

// S23 (D3): in quiet hours, only the day-end notice and reminders you set come as a notice.
const on = { on: true, breakAfter: 120, workEnd: 1080 }
const msg = (id: string, more: Partial<Message> = {}): Message => ({ id, at: at('22:00'), from: 'hasu', urgent: true, text: 'Leave now.', ...more })
const day = (now: number, ...messages: Message[]): State => ({ ...initialState(now), notices: on, messages })

describe('quiet hours and notices', () => {
  it('the day has quiet hours at both ends', () => {
    const s = initialState()
    expect(s.blocks.filter((b) => b.kind === 'quiet').map((b) => b.id)).toEqual(expect.arrayContaining(['quiet-am', 'quiet-pm']))
  })

  it('in quiet-pm a leave and a breaks message give no notice; a dayEnd one and a reminder do', () => {
    const pm = initialState().blocks.find((b) => b.id === 'quiet-pm')!
    const t = pm.start + 10
    expect(noticeOf(day(t, msg('a', { at: t, about: 'leave' })))).toBeUndefined()
    expect(noticeOf(day(t, msg('a', { at: t, about: 'breaks', text: 'Lunch.' })))).toBeUndefined()
    expect(noticeOf(day(t, msg('a', { at: t, about: 'dayEnd', text: 'Lights out.' })))?.id).toBe('a')
    expect(noticeOf(day(t, msg('a', { at: t, text: 'Reminder: call the dentist.' })))?.id).toBe('a')
  })

  it('a breaks message from 06:50, inside quiet-am, is still no notice at 07:05; one from 07:05 is', () => {
    expect(noticeOf(day(at('07:05'), msg('a', { at: at('06:50'), about: 'breaks', text: 'Stand up.' })))).toBeUndefined()
    expect(noticeOf(day(at('07:05'), msg('a', { at: at('07:05'), about: 'breaks', text: 'Stand up.' })))?.id).toBe('a')
    // Its own minute is when it was shown, when it waited first.
    expect(noticeOf(day(at('07:05'), msg('a', { at: at('06:50'), shown: at('07:01'), about: 'breaks', text: 'Stand up.' })))?.id).toBe('a')
  })

  it('behind a quiet-hours message, the newest one allowed comes, as with a kind turned off (review R3-002)', () => {
    const reminder = msg('r', { at: at('21:00'), text: 'Reminder: call the dentist.' })
    const pm = initialState().blocks.find((b) => b.id === 'quiet-pm')!
    const quiet = msg('q', { at: pm.start + 5, about: 'breaks', text: 'Stand up.' })
    expect(noticeOf(day(pm.start + 5, reminder, quiet))?.id).toBe('r')
    expect(noticeOf(day(pm.start + 5, { ...reminder, noticed: true }, quiet))).toBeUndefined()
  })

  it('noticeAllowed without a minute is as before', () => {
    const s = day(at('23:30'))
    expect(noticeAllowed(s, 'leave')).toBe(true)
    expect(noticeAllowed(s, 'leave', at('23:30'))).toBe(false)
    expect(noticeAllowed(s, 'dayEnd', at('23:30'))).toBe(true)
    expect(noticeAllowed(s, undefined, at('23:30'))).toBe(true)
    expect(noticeAllowed(s, 'breaks', at('12:00'))).toBe(true)
  })

  it('"which notices" says that leaving and breaks wait in quiet hours', () => {
    expect(settingsSaid('which notices', DEFAULT_SETTINGS)?.said).toBe(
      'Notices come for leaving, breaks and the end of the day. Reminders you set always come. In quiet hours, notices for leaving and breaks wait in Hasu.',
    )
    expect(settingsSaid('which notices', { ...DEFAULT_SETTINGS, noticesOff: ['leave', 'breaks'] })?.said).toBe(
      'Notices come for the end of the day, not for leaving or breaks. Reminders you set always come.',
    )
  })

  it('the browser notices pass the minute now', () => {
    const src = readFileSync(new URL('../runtime/useHasu.ts', import.meta.url), 'utf8')
    expect(src).toContain('noticeAllowed(s, about, s.now)')
  })
})
