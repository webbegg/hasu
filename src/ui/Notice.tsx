import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import { isOpen } from '../domain/selectors'
import { hhmm } from '../domain/time'
import type { CardAction } from '../domain/types'
import { asPayload, NOTICE_ACT, NOTICE_AWAY, NOTICE_EVENT, noticeKey, type NoticePayload } from '../runtime/notice'
import { NOTICE_KEY_EVENT } from '../runtime/settings'
import { playSound, soundFor } from '../sound/hasu'
import { CardView } from './Cards'
import { Rich } from './Rich'
import { LINE } from './swipe'

type Tauri = TauriGlobal & { event: TauriGlobal['event'] & { emitTo: (target: string, name: string, payload: unknown) => Promise<void> } }

const ease = [0.4, 0, 0.2, 1] as const
/** A card that settled by itself (a pickup saved at its time) shows how, then goes. */
const SETTLED_MS = 900

/**
 * The notice window (T31): one urgent card or line from Hasu, while the panel is closed. It
 * never takes the keyboard. Tap the card's buttons as in the chat; "Got it" for a line; swipe it
 * right (two fingers or a drag) and it goes, still waiting in Hasu; "Hasu" opens the panel.
 * It draws only what the hidden panel sends (`src/runtime/notice.ts`) and passes taps back.
 */
export function Notice({ tauri }: { tauri: Tauri }) {
  const [m, setM] = useState<NoticePayload | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const gone = useRef<string | undefined>(undefined)

  useEffect(() => {
    const take = (p: unknown) => {
      const next = asPayload(p)
      if (!next) return
      // A new message starts in place, not where the last one was swiped to.
      setM((cur) => {
        if (cur?.id !== next.id) x.set(0)
        return next
      })
    }
    const off = tauri.event.listen(NOTICE_EVENT, (e) => take(e.payload))
    void tauri.core
      .invoke('notice_current')
      .then(take)
      .catch(() => {})
    return () => void off.then((un) => un()).catch(() => {})
  }, [tauri, x])

  /**
   * Tells the hidden panel, once per message. If the notice is still on screen a moment later (the
   * panel was reloading, say), it tells it again; the panel counts a tap only once.
   */
  const current = useRef<string | undefined>(undefined)
  current.current = m?.id
  const tell = (name: string, payload: { id: string }, tries = 3) => {
    void tauri.event.emitTo('main', name, payload).catch(() => {})
    setTimeout(() => {
      if (document.hidden || current.current !== payload.id) return
      if (tries > 1) tell(name, payload, tries - 1)
      // The panel never answered: the buttons work again, so another tap can try.
      else gone.current = undefined
    }, 1500)
  }
  /** It is handled: the hidden panel marks it so, and the notice slides out. */
  const away = (id: string) => {
    if (gone.current === id) return
    gone.current = id
    tell(NOTICE_AWAY, { id })
  }
  const act = (p: NoticePayload, action: CardAction) => {
    if (gone.current === p.id) return
    gone.current = p.id
    const sound = p.sound && soundFor(p.card, action)
    if (sound) playSound(sound)
    tell(NOTICE_ACT, { id: p.id, cardId: p.card?.id, action } as { id: string })
  }

  // The notice shortcuts (T34): "do" presses the main button, as a tap; "back" sends it back,
  // as a swipe right. The keyboard never leaves the app you are in.
  const latest = useRef(m)
  latest.current = m
  // A message that just arrived is not answered by a key pressed for the one before it.
  const since = useRef({ id: '', at: 0 })
  if (m && since.current.id !== m.id) since.current = { id: m.id, at: performance.now() }
  useEffect(() => {
    const off = tauri.event.listen(NOTICE_KEY_EVENT, (e) => {
      const cur = latest.current
      if (!cur) return
      const does = noticeKey(e.payload, performance.now() - since.current.at)
      if (does === 'away') away(cur.id)
      else if (does === 'press') root.current?.querySelector<HTMLButtonElement>('.notice-body .btn.primary:not([disabled])')?.click()
    })
    return () => void off.then((un) => un()).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tauri])

  const settled = !!m?.card && !isOpen(m.card)
  useEffect(() => {
    if (!m || !settled) return
    const t = setTimeout(() => away(m.id), SETTLED_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.id, settled])

  // The window is as tall as the card: its height goes to the shell, which glides to it. Also
  // each time the notice comes on screen, two frames in, so it slides in only once painted.
  useLayoutEffect(() => {
    const el = root.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const report = () => void tauri.core.invoke('notice_size', { height: Math.ceil(el.offsetHeight) }).catch(() => {})
    const ro = new ResizeObserver(report)
    ro.observe(el)
    const on = () => {
      if (!document.hidden) requestAnimationFrame(() => requestAnimationFrame(report))
    }
    on()
    document.addEventListener('visibilitychange', on)
    return () => {
      ro.disconnect()
      document.removeEventListener('visibilitychange', on)
    }
  }, [tauri])

  // Swipe right, with two fingers: it follows, and letting go past the line sends it back.
  const wheel = useRef<ReturnType<typeof setTimeout>>(undefined)
  const moved = useRef(false)
  const letGo = (id: string, offset: number, velocity: number) => {
    if (offset >= LINE || velocity > 600) {
      away(id)
      return
    }
    void animate(x, 0, { duration: 0.18, ease })
  }

  return (
    <div className="notice" ref={root}>
      <AnimatePresence initial={false} mode="popLayout">
        {m && (
          <motion.div
            key={m.id}
            className="notice-body"
            style={{ x }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease }}
            drag="x"
            dragConstraints={{ left: 0 }}
            dragElastic={{ left: 0 }}
            dragMomentum={false}
            onDragStart={() => (moved.current = true)}
            onDragEnd={(_, info) => letGo(m.id, info.offset.x, info.velocity.x)}
            // A drag never presses a button, even one it started on.
            onClickCapture={(e) => {
              if (moved.current) {
                e.stopPropagation()
                e.preventDefault()
              }
              moved.current = false
            }}
            onPointerDown={() => (moved.current = false)}
            onWheel={(e) => {
              if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
              x.set(Math.max(0, x.get() - e.deltaX))
              clearTimeout(wheel.current)
              wheel.current = setTimeout(() => letGo(m.id, x.get(), 0), 140)
            }}
          >
            <button className="notice-from" onClick={() => void tauri.core.invoke('notice_open').catch(() => {})}>
              <Lotus />
              <span>
                Hasu · <span className="num">{hhmm(m.at)}</span>
              </span>
            </button>
            {m.card ? (
              <CardView card={m.card} act={(a) => act(m, a)} now={m.now} />
            ) : (
              <div className="card">
                <p className="notice-line">
                  <Rich text={m.text ?? ''} />
                </p>
                <footer className="card-foot">
                  <button className="btn primary" onClick={() => away(m.id)}>
                    Got it
                  </button>
                </footer>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The lotus, as in the menu bar. */
function Lotus() {
  return (
    <svg viewBox="0 0 32 32" width="14" height="14" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="16" cy="16" r="13" strokeWidth="2" strokeOpacity="0.5" />
      <path d="M9.5 15.5 Q16 23 22.5 15.5" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="10.5" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  )
}
