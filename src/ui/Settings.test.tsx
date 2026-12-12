import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TauriGlobal } from '../activity/tauri'
import { DEFAULT_SETTINGS } from '../domain/settings'
import { trackingLine, type Tracking } from '../domain/tracking'
import { applied, DataSection, DaySection, NoticesSection, RepliesSection, Settings, TrackingSection } from './Settings'

const waiting = { core: { invoke: () => new Promise(() => {}) }, event: { listen: () => new Promise(() => {}) } } as unknown as TauriGlobal

describe('the Settings window', () => {
  it('draws its rows at once, with placeholders for values not loaded yet', () => {
    const html = renderToStaticMarkup(<Settings tauri={waiting} />)
    for (const title of ['Open at login', 'Sounds', 'Appearance', 'Version']) expect(html).toContain(title)
    expect(html.match(/settings-skeleton/g)?.length).toBe(4)
    expect(html).not.toContain('role="switch"')
  })

  it('Notices (T35): the switch off with notices off', () => {
    const on = renderToStaticMarkup(<NoticesSection s={DEFAULT_SETTINGS} change={() => {}} />)
    for (const t of ['Urgent only', 'Over full-screen apps', '2 h', '1 h 30 min', '18:00', '21:00']) expect(on).toContain(t)
    expect(on).not.toMatch(/role="switch"[^>]*disabled/)
    const off = renderToStaticMarkup(<NoticesSection s={{ ...DEFAULT_SETTINGS, notices: 'off', breakAfter: 45 }} change={() => {}} />)
    expect(off).toContain('Every card waits in Hasu')
    expect(off).toMatch(/role="switch"[^>]*disabled/)
    // A value set some other way is still offered, in order.
    expect(off.indexOf('45 min')).toBeLessThan(off.indexOf('1 h</option>'))
  })

  it('Notices per kind (T39): a switch for each, off for a kind turned off, and all of them off with notices off', () => {
    expect(renderToStaticMarkup(<NoticesSection change={() => {}} />).match(/settings-skeleton/g)?.length).toBe(7)
    const on = renderToStaticMarkup(<NoticesSection s={{ ...DEFAULT_SETTINGS, noticesOff: ['breaks'] }} change={() => {}} />)
    for (const t of ['Time to leave', 'Breaks', 'End of the day', 'Reminders you set always come']) expect(on).toContain(t)
    expect(on).toMatch(/aria-checked="true" aria-label="Notices: Time to leave"/)
    expect(on).toMatch(/aria-checked="false" aria-label="Notices: Breaks"/)
    const off = renderToStaticMarkup(<NoticesSection s={{ ...DEFAULT_SETTINGS, notices: 'off' }} change={() => {}} />)
    expect(off).toMatch(/aria-label="Notices: End of the day" disabled/)
  })

  it('the leave line states the lead times kinds.test.ts pins, and no meeting notice (S3, review R3-001)', () => {
    const on = renderToStaticMarkup(<NoticesSection s={DEFAULT_SETTINGS} change={() => {}} />)
    expect(on).toContain('School and pickup: 10 minutes before and at the time, pickup also 20 minutes before.')
    expect(on).not.toMatch(/meeting/i)
  })

  it('Your day (T36): placeholders until loaded, then workdays, three times, and your habits', () => {
    expect(renderToStaticMarkup(<DaySection change={() => {}} />).match(/settings-skeleton/g)?.length).toBe(5)
    const html = renderToStaticMarkup(<DaySection s={DEFAULT_SETTINGS} change={() => {}} />)
    // Monday to Friday on, the weekend off, Monday first.
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(5)
    expect(html.indexOf('aria-label="Monday"')).toBeLessThan(html.indexOf('aria-label="Sunday"'))
    for (const t of ['05:30', '07:00', '21:30', '23:00', '16:30', '16:45', 'Remove Coffee', 'Remove Walk or exercise']) expect(html).toContain(t)
    expect(html).toMatch(/\+ (<!-- -->)?Add habit/)
    // Close has room for 12: no more can be added.
    const full = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, label: `H${i}`, unit: 'count' as const }))
    expect(renderToStaticMarkup(<DaySection s={{ ...DEFAULT_SETTINGS, habits: full }} change={() => {}} />)).not.toContain('Add habit')
  })

  it('Replies (T36): Hasu\'s rules in the installed app; what Claude sees, never app names or your email', () => {
    const built = renderToStaticMarkup(<RepliesSection dev={false} />)
    expect(built).toContain('Hasu&#x27;s rules')
    expect(built).toContain('Never app names, never your email.')
    expect(built).toContain('The app you installed uses Hasu&#x27;s rules.')
    expect(renderToStaticMarkup(<RepliesSection dev />)).toContain('Switch in the TEST bar')
  })

  it('Data (T36): where it lives, a copy to Downloads, and erase asked twice', () => {
    const html = renderToStaticMarkup(<DataSection st={{ erase: 'idle' }} act={() => {}} />)
    for (const t of ['hasu.db', 'Show in Finder', 'Export', 'Erase…']) expect(html).toContain(t)
    const asked = renderToStaticMarkup(<DataSection st={{ erase: 'confirm' }} act={() => {}} />)
    expect(asked).toContain('This cannot be undone. Your settings stay.')
    expect(asked).toMatch(/>Keep<.*>Erase</s)
    expect(renderToStaticMarkup(<DataSection st={{ erase: 'done', saved: 'Hasu export 2026-12-01.json' }} act={() => {}} />)).toMatch(
      /Saved to Downloads: Hasu export 2026-12-01.json[\s\S]*Erased. Hasu started a fresh day with nothing in it./,
    )
    expect(renderToStaticMarkup(<DataSection st={{ erase: 'failed', saved: false }} act={() => {}} />)).toMatch(/could not save the copy[\s\S]*could not erase everything/)
  })

  it('Tracking (T35): placeholders until the panel has told it, then the switch, private apps and your rules', () => {
    expect(renderToStaticMarkup(<TrackingSection t={null} act={() => {}} />).match(/settings-skeleton/g)?.length).toBe(3)
    const html = renderToStaticMarkup(
      <TrackingSection t={{ paused: false, since: 8 * 60 + 12, hidden: ['WhatsApp'], apps: { Slack: 'talk', Figma: 'design' }, seen: ['Code'] }} act={() => {}} />,
    )
    expect(html).toContain('On since 08:12.')
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('Remove WhatsApp')
    // Rules in order, with the kind as the window names it.
    expect(html.indexOf('Figma <b>design</b>')).toBeLessThan(html.indexOf('Slack <b>messages</b>'))
    expect(html).toMatch(/\+ (<!-- -->)?Add rule/)
  })

  it('Tracking: the switch redraws at once with the time it flipped, not the old one', () => {
    const on: Tracking = { paused: false, since: 14 * 60 + 58, hidden: [], apps: {}, seen: [] }
    const paused = applied(on, { t: 'pause' }, 16 * 60 + 41.4)
    expect(trackingLine(paused)).toBe('Paused since 16:41. On is the same as "resume tracking".')
    expect(trackingLine(applied(paused, { t: 'resume' }, 16 * 60 + 50))).toBe('On since 16:50. Off is the same as "pause tracking".')
    // Already so: nothing changes, so neither does the time.
    expect(applied(on, { t: 'resume' }, 16 * 60 + 41)).toBe(on)
  })
})
