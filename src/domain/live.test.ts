import { describe, expect, it } from 'vitest'
import { due } from '../mock/script'
import { headerOf } from './inbox'
import { afterErase, dayKey, minuteOf, openAt, realDay, restore, serialize } from './live'
import { reduce } from './machine'
import { DEFAULT_PLAN } from './settings'
import { at } from './time'

// Local dates: 2026-11-30 is a Monday, 2026-12-05 a Saturday.
const monday = new Date(2026, 10, 30, 9, 20, 30)
const tuesday = new Date(2026, 11, 1, 7, 5)
const saturday = new Date(2026, 11, 5, 10, 0)

describe('real day', () => {
  it('reads the local date and time', () => {
    expect(dayKey(monday)).toBe('2026-11-30')
    expect(minuteOf(monday)).toBeCloseTo(at('09:20') + 0.5)
  })

  it('starts a school day on weekdays and a free day on weekends', () => {
    const mon = realDay(monday)
    expect(mon.real).toBe(true)
    expect(mon.weekday).toBe('Monday')
    expect(mon.blocks.map((b) => b.id)).toContain('pickup')
    const sat = realDay(saturday)
    expect(sat.weekday).toBe('Saturday')
    expect(sat.blocks.map((b) => b.id)).not.toContain('school')
    expect(sat.blocks.map((b) => b.id)).toContain('bedtime')
  })

  it('never plays the made-up work scenes', () => {
    const s = realDay(new Date(2026, 10, 30, 0, 1))
    const ids = due(s, 0, at('23:59')).map((e) => e.id)
    expect(ids).not.toContain('plan')
    expect(ids).not.toContain('sam')
    expect(ids).not.toContain('ci')
    expect(ids).not.toContain('brief')
    expect(ids).toContain('morning')
    expect(ids).toContain('pickup-now')
  })

  it('plays no school scenes on a weekend', () => {
    const ids = due(realDay(new Date(2026, 11, 5, 0, 1)), 0, at('23:59')).map((e) => e.id)
    expect(ids).not.toContain('leave-now')
    expect(ids).not.toContain('pickup-now')
    expect(ids).toContain('bedtime')
    expect(ids).toContain('shutdown')
  })

  // The greeting with the real weekday moved to Open the day (rituals.test.ts).

  it('a new day is planned from your settings (T36); the pickup and close scenes follow it', () => {
    const plan = { ...DEFAULT_PLAN, pickup: at('17:15'), closeAt: at('22:30') }
    const s = realDay(new Date(2026, 10, 30, 0, 1), { plan })
    expect(s.plan).toEqual(plan)
    const leave = due(s, at('16:59'), at('17:00'))
    expect(leave.map((e) => e.id)).toContain('pickup-now')
    const steps = leave.find((e) => e.id === 'pickup-now')!.steps(s)
    expect(steps[0]).toMatchObject({ text: 'Leave now. School gate at 17:15.' })
    expect(due(s, at('22:29'), at('22:30')).map((e) => e.id)).toEqual(['shutdown'])
    const quiet = due(s, at('22:59'), at('23:00'))
    expect(quiet.map((e) => e.id)).toEqual(['quiet'])
    expect(quiet[0].steps(s)[0]).toMatchObject({ text: 'Quiet hours until 07:00. Good night.' })
  })

  it('a day saved with the Go through view open (before T42) reads back on the home, not on a gone overlay (review R4-001)', () => {
    const s = realDay(monday)
    const old = { ...s, overlay: 'stack' } as unknown as typeof s
    expect(restore(serialize(old, monday), monday).overlay).toBe('none')
    const focus = { ...s, overlay: 'focus' as const }
    expect(restore(serialize(focus, monday), monday).overlay).toBe('focus')
  })

  it('a day saved before envelopes (T41) reads back, its cards with a header from their kind', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'post', message: { id: 'm1', at: s.now, from: 'hasu', text: 'Hello' } })
    s = reduce(s, { type: 'post', message: { id: 'm2', at: s.now, from: 'hasu', card: { kind: 'choice', id: 'c', question: 'Which?', options: [] } } })
    // As it was saved before T41: no source, why, expires or reply on any message.
    const old = { ...s, messages: s.messages.map(({ source: _s, why: _w, expires: _e, reply: _r, ...m }) => m) }
    const back = restore(serialize(old, monday), monday)
    expect(back.messages.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(back.messages.every((m) => m.expires === undefined && m.source === undefined)).toBe(true)
    expect(headerOf(back.messages[1])).toBe('Do · Hasu · 09:20')
  })

  it('an open nudge saved before envelopes never passes; a held line saved then is stamped when released (review R3-005)', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'post', message: { id: 'n', at: s.now, from: 'hasu', card: { kind: 'nudge', id: 'n', signal: 'coffee', action: 'water', why: 'That is your 3rd coffee today.', status: 'open' } } })
    s = reduce(s, { type: 'focusStart', blockId: 'focus1' })
    s = reduce(s, { type: 'post', message: { id: 'l', at: s.now, from: 'hasu', text: 'Lunch at 13:00.' } })
    const old = { ...s, messages: s.messages.map(({ source: _s, why: _w, expires: _e, reply: _r, ...m }) => m) }
    let back = restore(serialize(old, monday), monday)
    back = reduce(reduce(back, { type: 'tick', now: at('10:40') }), { type: 'focusEnd' })
    back = reduce(back, { type: 'tick', now: at('23:00') })
    expect(back.messages.find((m) => m.id === 'n')!.passed).toBeUndefined()
    expect(back.messages.find((m) => m.id === 'l')!.expires).toBe(at('11:30'))
  })

  it('after Erase (T36), a fresh day keeps your choices: app rules, private apps, your day, notices and sound', () => {
    let s = realDay(monday, { plan: { ...DEFAULT_PLAN, pickup: at('17:00') }, notices: { on: false, breakAfter: 90, workEnd: at('17:30') }, sound: false })
    s = { ...s, activity: { ...s.activity, apps: { Figma: 'design' }, hidden: ['WhatsApp'] } }
    s = reduce(s, { type: 'park', id: 'p1', text: 'A thought' })
    s = reduce(s, { type: 'post', message: { id: 'm1', at: s.now, from: 'hasu', text: 'Hello' } })
    const raw = afterErase(serialize(s, monday), monday)!
    const back = restore(raw, monday)
    expect(back.activity.apps).toEqual({ Figma: 'design' })
    expect(back.activity.hidden).toEqual(['WhatsApp'])
    expect(back.plan?.pickup).toBe(at('17:00'))
    expect(back.blocks.find((b) => b.id === 'pickup')?.start).toBe(at('16:45'))
    expect(back.notices?.on).toBe(false)
    expect(back.sound).toBe(false)
    expect(back.messages).toEqual([])
    expect(back.parked).toEqual([])
    expect(afterErase(null, monday)).toBeNull()
    expect(afterErase('not json', monday)).toBeNull()
  })

  it('with no saved plan, the day is planned from your saved settings; a broken saved plan is ignored', () => {
    const own = { plan: { ...DEFAULT_PLAN, pickup: at('17:00') } }
    expect(restore(null, monday, [], own).blocks.find((b) => b.id === 'pickup')?.start).toBe(at('16:45'))
    const fri = { ...realDay(new Date(2026, 11, 4, 20, 0)), plan: { workdays: 'x' } as never }
    const sat = restore(serialize(fri, new Date(2026, 11, 4, 20, 0)), saturday, [], own)
    expect(sat.plan?.pickup).toBe(at('17:00'))
    const mon = restore(serialize({ ...fri, plan: { workdays: 'x' } as never }, new Date(2026, 11, 4, 20, 0)), new Date(2026, 11, 7, 9, 0))
    expect(mon.plan).toBeUndefined()
    expect(mon.blocks.some((b) => b.id === 'school')).toBe(true)
  })

  it('quiet hours name the wake time of the next day: a Friday night says 07:30', () => {
    const fri = realDay(new Date(2026, 11, 4, 0, 1))
    const quiet = due(fri, at('21:59'), at('22:00')).find((e) => e.id === 'quiet')!
    expect(quiet.steps(fri)[0]).toMatchObject({ text: 'Quiet hours until 07:30. Good night.' })
  })

  it('the plan you set is carried to the next day, and plans it', () => {
    const plan = { ...DEFAULT_PLAN, workdays: [1, 2, 3, 4, 5, 6] }
    const fri = realDay(new Date(2026, 11, 4, 20, 0), { plan })
    const sat = restore(serialize(fri, new Date(2026, 11, 4, 20, 0)), saturday)
    expect(sat.plan).toEqual(plan)
    expect(sat.blocks.map((b) => b.id)).toContain('school')
  })
})

describe('saving the day', () => {
  it('a reload on the same day restores it, settled', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'park', id: 'p1', text: 'Rewrite the button' })
    s = reduce(s, { type: 'agent', status: 'working', activity: 'Reading' })
    s = reduce(s, { type: 'post', message: { id: 'm1', at: s.now, from: 'hasu', text: 'Half', streaming: true } })
    const back = restore(serialize(s, monday), new Date(2026, 10, 30, 11, 0))
    expect(back.parked.map((p) => p.text)).toEqual(['Rewrite the button'])
    expect(back.agent.status).toBe('idle')
    expect(back.messages[0].streaming).toBe(false)
    expect(back.now).toBe(s.now)
  })

  it('a reopened day shows the time now on its first screen, not the time it was saved', () => {
    const s = realDay(monday)
    const later = new Date(2026, 10, 30, 11, 0)
    expect(openAt(restore(serialize(s, monday), later), later).now).toBe(minuteOf(later))
    // A save from later than now (a changed clock) is left for the catch-up to reset.
    const early = new Date(2026, 10, 30, 8, 0)
    expect(openAt(restore(serialize(s, monday), early), early).now).toBe(s.now)
  })

  it('a new day starts fresh and carries what is still yours', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'park', id: 'p1', text: 'Rewrite the button' })
    s = reduce(s, { type: 'win', text: 'Focus block 1' })
    s = reduce(s, { type: 'sound', on: false })
    s = { ...s, breadcrumb: 'cart.spec.ts, line 40' }
    const next = restore(serialize(s, monday), tuesday)
    expect(next.weekday).toBe('Tuesday')
    expect(next.now).toBeCloseTo(at('07:05'))
    expect(next.messages).toEqual([])
    expect(next.wins).toEqual([])
    expect(next.parked.map((p) => p.text)).toEqual(['Rewrite the button'])
    expect(next.breadcrumb).toBe('cart.spec.ts, line 40')
    expect(next.sound).toBe(false)
  })

  it('parked thoughts already shown at a closed shutdown do not come back', () => {
    let s = realDay(new Date(2026, 10, 30, 21, 40))
    s = reduce(s, { type: 'park', id: 'p1', text: 'Old thought' })
    s = reduce(s, {
      type: 'post',
      message: { id: 'w', at: s.now, from: 'hasu', card: { kind: 'wins', id: 'wins', wins: [], parked: ['Old thought'], tomorrow: '', habits: [], status: 'open' } },
    })
    s = reduce(s, { type: 'card', cardId: 'wins', action: { type: 'close' } })
    expect(restore(serialize(s, monday), tuesday).parked).toEqual([])
  })

  it('kinds of card you called Not useful stay muted into the next day, and Erase forgets them (T37)', () => {
    const s = { ...realDay(monday), muted: { coffee: '2026-12-14' } }
    expect(restore(serialize(s, monday), tuesday).muted).toEqual({ coffee: '2026-12-14' })
    expect(restore(afterErase(serialize(s, monday), tuesday), tuesday).muted).toBeUndefined()
  })

  it('a new day knows yesterday from memory', () => {
    const s = restore(serialize(realDay(monday), monday), tuesday, [
      { date: '2026-11-30', weekday: 'Monday', habits: {}, wins: [], breadcrumb: null, closed: false },
    ])
    expect(s.prev).toEqual({ date: '2026-11-30', weekday: 'Monday', closed: false })
    expect(restore(null, tuesday).prev).toBeNull()
  })

  it('bad or missing storage gives a fresh day', () => {
    expect(restore(null, monday).messages).toEqual([])
    expect(restore('{nope', monday).real).toBe(true)
  })

  it('a damaged saved day (a list saved as text) is mended, not thrown away: the panel draws it with its lines', () => {
    const base = { ...realDay(monday), messages: [{ id: 'm1', at: 560, from: 'you' as const, text: 'The one thing' }] }
    for (const path of ['messages', 'activity.stretches']) {
      const saved = JSON.parse(serialize(base, monday))
      const [a, b] = path.split('.')
      const o = b ? saved.state[a] : saved.state
      o[b ?? a] = JSON.stringify(o[b ?? a])
      const r = restore(JSON.stringify(saved), monday)
      expect(r.messages.map((m) => m.text), path).toEqual(['The one thing'])
      expect(Array.isArray(r.activity.stretches), path).toBe(true)
    }
    // A list that cannot be read back is empty, and the rest of the day stays.
    const bad = JSON.parse(serialize(base, monday))
    bad.state.blocks = 5
    const r = restore(JSON.stringify(bad), monday)
    expect([r.blocks, r.messages.length]).toEqual([[], 1])
    // Tracking, topics and ideas saved as text, and empty items in a list, are mended too.
    const more = JSON.parse(serialize({ ...base, activity: { ...base.activity, apps: { 'com.x': 'code' as const } } }, monday))
    more.state.activity = JSON.stringify(more.state.activity)
    more.state.topics = JSON.stringify([])
    more.state.ideas = 'nope'
    more.state.messages = [null, ...more.state.messages]
    const m = restore(JSON.stringify(more), monday)
    expect([Array.isArray(m.activity.stretches), m.activity.apps, m.topics, m.ideas, m.messages.length]).toEqual([true, { 'com.x': 'code' }, [], [], 1])
    for (const activity of ['nope', 5, null]) {
      const odd = JSON.parse(serialize(base, monday))
      odd.state.activity = activity
      expect(restore(JSON.stringify(odd), monday).activity.stretches).toEqual([])
      expect(restore(JSON.stringify(odd), tuesday).activity.apps).toEqual({})
    }
  })

  it('a damaged saved day keeps your choices, today and into the next day', () => {
    const base = realDay(monday)
    const plan = { ...DEFAULT_PLAN, pickup: 1050 }
    const notices = { on: false, breakAfter: 90, workEnd: 1080 }
    const s = {
      ...base,
      sound: false,
      plan,
      notices,
      muted: { coffee: '2026-12-14' },
      activity: { ...base.activity, apps: { 'com.x': 'code' as const }, hidden: ['com.y'] },
    }
    for (const path of ['messages', 'blocks', 'parked', 'reminders', 'wins', 'habits', 'reliefs', 'fired', 'activity.stretches']) {
      const saved = JSON.parse(serialize(s, monday))
      const [a, b] = path.split('.')
      const o = b ? saved.state[a] : saved.state
      o[b ?? a] = JSON.stringify(o[b ?? a] ?? [])
      for (const d of [monday, tuesday]) {
        const r = restore(JSON.stringify(saved), d)
        expect(Array.isArray(r.messages), path).toBe(true)
        expect(Array.isArray(r.activity.stretches), path).toBe(true)
        expect(r.activity.apps, path).toEqual({ 'com.x': 'code' })
        expect(r.activity.hidden, path).toEqual(['com.y'])
        expect([r.sound, r.plan?.pickup, r.notices, r.muted], path).toEqual([false, 1050, notices, { coffee: '2026-12-14' }])
      }
    }
  })
})
