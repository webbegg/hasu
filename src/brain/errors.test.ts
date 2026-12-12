import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initialState } from '../domain/machine'
import { ask, setFake } from './client'
import { BrainError, BrainStopped, whyOf } from './errors'
import { fromRules } from './fallback'

// Local times, so the strings do not depend on the time zone (F128).
const NOW = new Date(2026, 11, 5, 10, 42).getTime()
const TODAY_14 = new Date(2026, 11, 5, 14, 0).getTime()
const MON_09 = new Date(2026, 11, 7, 9, 0).getTime()

describe('each kind to its line (S18)', () => {
  it('names each kind plainly', () => {
    expect(whyOf(new BrainError('timeout', 'x'), false, NOW)).toBe('Claude took more than 25 s.')
    expect(whyOf(new BrainError('signedout', 'x'), false, NOW)).toBe('Claude is signed out.')
    expect(whyOf(new BrainError('malformed', 'x'), false, NOW)).toBe("Claude's answer did not fit.")
    expect(whyOf(new BrainError('other', 'x'), false, NOW)).toBe('Claude did not answer.')
    expect(whyOf(new Error('x'), false, NOW)).toBe('Claude did not answer.')
  })

  it('gives the reset time for a limit, today or on another day', () => {
    expect(whyOf(new BrainError('limit', 'x', TODAY_14), false, NOW)).toBe("Claude's limit resets at 14:00.")
    expect(whyOf(new BrainError('limit', 'x', MON_09), false, NOW)).toBe("Claude's limit resets on Mon at 09:00.")
    expect(whyOf(new BrainError('limit', 'x'), false, NOW)).toBe("Claude's limit is reached.")
  })

  it('says the Mac is offline whatever the kind (F121)', () => {
    for (const k of ['timeout', 'signedout', 'limit', 'malformed', 'other'] as const) expect(whyOf(new BrainError(k, 'x', TODAY_14), true, NOW)).toBe('The Mac is offline.')
  })

  it("keeps the rules' second sentence in the aside", () => {
    const out = fromRules([{ type: 'say', text: 'Parked.' }], whyOf(new BrainError('timeout', 'x'), false, NOW))
    expect(out[0]).toMatchObject({ aside: "Claude took more than 25 s. This reply is from Hasu's rules." })
  })
})

describe('ask names what went wrong (S18)', () => {
  const s = initialState()
  const uid = (p: string) => `${p}1`
  const fetchMock = vi.fn()
  const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    setFake(null)
  })
  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const caught = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e)

  it("uses the 502 body's kind, and other without one", async () => {
    fetchMock.mockReturnValueOnce(reply(502, { error: 'no login', kind: 'signedout' }))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'signedout' })
    fetchMock.mockReturnValueOnce(reply(502, { error: 'boom' }))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'other' })
    fetchMock.mockReturnValueOnce(reply(502, { error: 'boom', kind: 'explode' }))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'other' })
  })

  it('makes a toSteps null malformed (F79)', async () => {
    fetchMock.mockReturnValueOnce(reply(200, { wire: 'not the wire', ms: 0 }))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'malformed' })
    fetchMock.mockReturnValueOnce(reply(200, { wire: { say: '', ops: [] }, ms: 0 }))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'malformed' })
  })

  it('makes a failed fetch other', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await caught(ask('hi', s, uid))).toMatchObject({ kind: 'other' })
  })

  it('holds a limit until its reset without calling the server, the same line each time', async () => {
    fetchMock.mockReturnValueOnce(reply(502, { error: 'limit', kind: 'limit', resetsAt: TODAY_14 }))
    const first = await caught(ask('hi', s, uid))
    const second = await caught(ask('again', s, uid))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(second).toBe(first)
    expect(whyOf(second, false, Date.now())).toBe("Claude's limit resets at 14:00.")
    vi.setSystemTime(TODAY_14)
    fetchMock.mockReturnValueOnce(reply(200, { wire: { say: 'Back.', ops: [] }, ms: 5 }))
    expect((await ask('hi', s, uid)).steps).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('holds nothing for a limit without a reset', async () => {
    fetchMock.mockReturnValueOnce(reply(502, { error: 'limit', kind: 'limit' }))
    await caught(ask('hi', s, uid))
    fetchMock.mockReturnValueOnce(reply(200, { wire: { say: 'Back.', ops: [] }, ms: 5 }))
    await ask('hi', s, uid)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('lets setFake clear a held limit (F122)', async () => {
    fetchMock.mockReturnValueOnce(reply(502, { error: 'limit', kind: 'limit', resetsAt: TODAY_14 }))
    await caught(ask('hi', s, uid))
    setFake(null)
    fetchMock.mockReturnValueOnce(reply(200, { wire: { say: 'Back.', ops: [] }, ms: 5 }))
    await ask('hi', s, uid)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('throws BrainStopped, not a timeout, when the caller aborts (F120)', async () => {
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))))
    const stop = new AbortController()
    const p = caught(ask('hi', s, uid, stop.signal))
    stop.abort()
    const e = await p
    expect(e).toBeInstanceOf(BrainStopped)
    expect(e).not.toBeInstanceOf(BrainError)
  })

  it("names the client's own timeout timeout, after 25 + 5 s (R3-001)", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(NOW)
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))))
    let settled = false
    const p = caught(ask('hi', s, uid, new AbortController().signal)).finally(() => (settled = true))
    await vi.advanceTimersByTimeAsync(29_999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const e = await p
    expect(e).toBeInstanceOf(BrainError)
    expect(e).toMatchObject({ kind: 'timeout' })
    expect(whyOf(e, false, NOW)).toBe('Claude took more than 25 s.')
  })

  it('works where AbortSignal.any is missing, as in older Mac web views (R4-002)', async () => {
    vi.stubGlobal('AbortSignal', Object.assign(Object.create(AbortSignal), { any: undefined, timeout: AbortSignal.timeout }))
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))))
    const stop = new AbortController()
    const p = caught(ask('hi', s, uid, stop.signal))
    stop.abort()
    expect(await p).toBeInstanceOf(BrainStopped)
  })

  it('sends the fake mode header only when one is set', async () => {
    setFake('slow')
    fetchMock.mockReturnValueOnce(reply(200, { wire: { say: 'Fake.', ops: [] }, ms: 0 }))
    await ask('hi', s, uid)
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'x-hasu-fake': 'slow' })
  })
})
