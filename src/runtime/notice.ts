import { useEffect, useRef, useState } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import { noticeOf } from '../domain/notice'
import type { Action, Card, CardAction, Message, Minute, State } from '../domain/types'

/**
 * The notice (T31): while the panel is closed, the newest urgent card or line comes to you in
 * its own small window, top right, sliding in like the panel (`src-tauri`, `src/ui/Notice.tsx`).
 * The hidden panel keeps the day and decides; the notice only draws and passes taps back.
 */

/** Hasu → the notice page. */
export const NOTICE_EVENT = 'hasu://notice'
/** The notice page → Hasu: a tap on the card, then it is handled. */
export const NOTICE_ACT = 'hasu://notice-act'
/** The notice page → Hasu: "Got it", sent back, or settled: handled, it goes. */
export const NOTICE_AWAY = 'hasu://notice-away'

/** What the notice draws: the message, the time now (for "in 5 min"), and whether taps sound. */
export type NoticePayload = { id: string; at: Minute; now: Minute; sound: boolean; text?: string; card?: Card }
/** `sent` when the panel page just loaded: whatever is on screen is not known, so it is cleared. */
export const UNKNOWN = '?'

/** A tap from the notice counts once, and only for a message still to handle. */
export const stillToHandle = (s: Pick<State, 'messages'>, id: string): boolean => s.messages.some((m) => m.id === id && !m.noticed)

export type NoticeMove = { do: 'show'; payload: NoticePayload } | { do: 'hide' } | { do: 'seen'; id: string } | { do: 'none' }

export const payloadOf = (m: Message, now: Minute, sound: boolean): NoticePayload => ({
  id: m.id,
  at: m.at,
  now,
  sound,
  ...(m.text ? { text: m.text } : {}),
  ...(m.card ? { card: m.card } : {}),
})

/**
 * What to do about the notice. `next`: what there is to notice now. `visible`: the panel is
 * open. `sent`: what was last sent to the notice (JSON), if it is showing.
 */
export const noticeMove = ({ next, visible, sent }: { next?: NoticePayload; visible: boolean; sent?: string }): NoticeMove => {
  if (next && visible) return { do: 'seen', id: next.id }
  if (next) return JSON.stringify(next) === sent ? { do: 'none' } : { do: 'show', payload: next }
  return sent ? { do: 'hide' } : { do: 'none' }
}

/** A notice key is ignored this long after a new message, the time to see that it changed. */
export const SETTLE_MS = 700

/**
 * What a notice key does (T34), `shownFor` ms after the message on screen came: "back" sends it
 * back at once (it still waits in Hasu); "do" presses its main button, but not for a message that
 * just came, so a key pressed for the one before never answers it.
 */
export const noticeKey = (key: unknown, shownFor: number): 'away' | 'press' | null => {
  if (key === 'back') return 'away'
  return key === 'do' && shownFor >= SETTLE_MS ? 'press' : null
}

/** The notice page keeps only the fields it draws. */
export const asPayload = (p: unknown): NoticePayload | null => {
  if (!p || typeof p !== 'object') return null
  const o = p as Record<string, unknown>
  if (typeof o.id !== 'string' || typeof o.at !== 'number' || typeof o.now !== 'number' || typeof o.sound !== 'boolean') return null
  if (o.text !== undefined && typeof o.text !== 'string') return null
  const card = o.card as { kind?: unknown } | undefined
  if (card !== undefined && (typeof card !== 'object' || card === null || typeof card.kind !== 'string')) return null
  return { id: o.id, at: o.at, now: o.now, sound: o.sound, ...(o.text ? { text: o.text } : {}), ...(card ? { card: card as Card } : {}) }
}

const tauriOf = () => (globalThis as { __TAURI__?: Partial<TauriGlobal> }).__TAURI__

/**
 * Whether an urgent line comes as a system notification: a real day in a background browser tab.
 * Never in the Mac app, where the notice window brings it (T31), so it never comes twice.
 */
export const browserNotifies = (o: { text?: string; real: boolean; hidden: boolean; permission?: string; tauri: boolean }): boolean =>
  !!o.text && o.real && o.hidden && !o.tauri && o.permission === 'granted'

/** The Mac app never asks for browser notifications. */
export const inMacApp = (): boolean => !!tauriOf()

/** In this window, now. */
export const browserNotifiesHere = (text: string | undefined, real: boolean): boolean =>
  browserNotifies({
    text,
    real,
    hidden: typeof document !== 'undefined' && document.hidden,
    permission: typeof Notification === 'undefined' ? undefined : Notification.permission,
    tauri: inMacApp(),
  })

/** Whether to ask for browser notifications, on your first touch: a real day in a browser, still undecided. */
export const asksForNotifications = (real: boolean): boolean =>
  real && !inMacApp() && typeof Notification !== 'undefined' && Notification.permission === 'default'

/** In the Tauri shell: sends the notice, takes its taps, and marks it handled. Elsewhere, nothing. */
export function useNotice(state: State, act: (cardId: string, action: CardAction, opts?: { quiet?: boolean }) => void, dispatch: (a: Action) => void) {
  const shown = useRef<string | undefined>(undefined)
  const sent = useRef<string | undefined>(UNKNOWN)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  useEffect(() => {
    const on = () => {
      // The panel just closed: send again, in case the shell held it back while the panel was open.
      if (document.hidden && sent.current) sent.current = UNKNOWN
      setVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  const m = noticeOf(state, shown.current)
  const next = m && payloadOf(m, state.now, state.sound)
  const key = next ? JSON.stringify(next) : ''
  useEffect(() => {
    const core = tauriOf()?.core
    if (!core) return
    const move = noticeMove({ next: key ? (JSON.parse(key) as NoticePayload) : undefined, visible, sent: sent.current })
    if (move.do === 'show') {
      sent.current = JSON.stringify(move.payload)
      shown.current = move.payload.id
      void core.invoke('notice_show', { message: move.payload }).catch(() => {})
    } else if (move.do === 'hide') {
      sent.current = undefined
      shown.current = undefined
      void core.invoke('notice_hide').catch(() => {})
    } else if (move.do === 'seen') dispatch({ type: 'noticed', id: move.id })
  }, [key, visible, dispatch])

  // Registered once, so a tap never arrives while the listeners are being replaced.
  const live = useRef({ state, act, dispatch })
  live.current = { state, act, dispatch }
  useEffect(() => {
    const ev = tauriOf()?.event
    if (!ev) return
    const id = (p: unknown) => (p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string' ? (p as { id: string }).id : undefined)
    const offs = [
      ev.listen(NOTICE_ACT, (e) => {
        const p = e.payload as { id?: unknown; cardId?: unknown; action?: { type?: unknown } }
        const m = id(p)
        const { state, act, dispatch } = live.current
        if (!m || typeof p.cardId !== 'string' || typeof p.action?.type !== 'string' || !stillToHandle(state, m)) return
        // The notice page already played the tap's sound, where you tapped.
        act(p.cardId, p.action as CardAction, { quiet: true })
        dispatch({ type: 'noticed', id: m })
      }),
      ev.listen(NOTICE_AWAY, (e) => {
        const m = id(e.payload)
        if (m) live.current.dispatch({ type: 'noticed', id: m })
      }),
    ]
    return () => offs.forEach((o) => void o.then((un) => un()).catch(() => {}))
  }, [])
}
