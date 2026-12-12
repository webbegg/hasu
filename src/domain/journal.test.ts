import { describe, expect, it } from 'vitest'
import { archive, journalOf, prevOf, recordOf, seedHistory, upsert, type DayRecord } from './journal'
import { realDay, serialize } from './live'
import { reduce } from './machine'

const monday = new Date(2026, 10, 30, 9, 0)
const tuesday = new Date(2026, 11, 1, 7, 5)

const rec = (date: string, extra: Partial<DayRecord> = {}): DayRecord => ({
  date,
  weekday: 'Monday',
  habits: {},
  wins: [],
  breadcrumb: null,
  closed: false,
  ...extra,
})

describe('day record', () => {
  it('sums the day into one line of memory', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'habit', log: { id: 'a', habit: 'coffee', at: 500, amount: 2 } })
    s = reduce(s, { type: 'habit', log: { id: 'b', habit: 'move', at: 600, amount: 30 } })
    s = reduce(s, { type: 'today', patch: { sleep: 2, energy: 1, one: 'Tokens RFC' } })
    s = reduce(s, { type: 'win', text: 'Focus block 1' })
    expect(recordOf(s, '2026-11-30')).toEqual({
      date: '2026-11-30',
      weekday: 'Monday',
      sleep: 2,
      energy: 1,
      one: 'Tokens RFC',
      habits: { coffee: 2, move: 30 },
      wins: ['Focus block 1'],
      breadcrumb: null,
      closed: false,
    })
  })

  it('is closed once the Close card is closed', () => {
    let s = realDay(new Date(2026, 10, 30, 21, 40))
    s = reduce(s, {
      type: 'post',
      message: { id: 'w', at: s.now, from: 'hasu', card: { kind: 'wins', id: 'wins', wins: [], parked: [], tomorrow: '', habits: [], status: 'open' } },
    })
    s = reduce(s, { type: 'card', cardId: 'wins', action: { type: 'close' } })
    expect(recordOf(s, '2026-11-30').closed).toBe(true)
  })
})

describe('journal', () => {
  it('keeps one record per date, in date order', () => {
    const j = upsert(upsert([rec('2026-11-29')], rec('2026-11-27')), rec('2026-11-29', { closed: true }))
    expect(j.map((r) => [r.date, r.closed])).toEqual([
      ['2026-11-27', false],
      ['2026-11-29', true],
    ])
  })

  it('yesterday is the last record before today', () => {
    const j = [rec('2026-11-27'), rec('2026-11-28', { weekday: 'Saturday', closed: true })]
    expect(prevOf(j, monday)).toEqual({ date: '2026-11-28', weekday: 'Saturday', closed: true })
    expect(prevOf([], monday)).toBeNull()
  })

  it('a day left open is archived when the next day starts', () => {
    let s = realDay(monday)
    s = reduce(s, { type: 'win', text: 'Shipped' })
    const j = archive(serialize(s, monday), [], tuesday)
    expect(j).toHaveLength(1)
    expect(j[0]).toMatchObject({ date: '2026-11-30', wins: ['Shipped'], closed: false })
    expect(archive(serialize(s, monday), [], monday)).toEqual([])
  })
})

describe('saved memory', () => {
  it('a first run (nothing saved, or unreadable) gets the mock history; an empty saved memory stays empty (after Erase)', () => {
    const d = new Date(2026, 11, 1)
    expect(journalOf(null, d)).toEqual(seedHistory(d))
    expect(journalOf('not json', d)).toEqual(seedHistory(d))
    expect(journalOf('[]', d)).toEqual([])
    const one = [{ date: '2026-11-30' }]
    expect(journalOf(JSON.stringify(one), d)).toEqual(one)
  })
})

describe('mock history', () => {
  const h = seedHistory(monday)

  it('has the 21 days before today, marked as mock', () => {
    expect(h).toHaveLength(21)
    expect(h[0].date).toBe('2026-11-09')
    expect(h.at(-1)?.date).toBe('2026-11-29')
    expect(h.every((r) => r.mock && r.closed)).toBe(true)
  })

  it('is the same every time', () => {
    expect(seedHistory(monday)).toEqual(h)
  })

  it('has a pattern worth learning: walk days have less overthinking', () => {
    const avg = (rs: DayRecord[]) => rs.reduce((n, r) => n + (r.habits.overthink ?? 0), 0) / rs.length
    const walked = h.filter((r) => (r.habits.move ?? 0) >= 20)
    const not = h.filter((r) => (r.habits.move ?? 0) < 20)
    expect(walked.length).toBeGreaterThan(5)
    expect(avg(walked)).toBeLessThan(avg(not))
  })
})
