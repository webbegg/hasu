import '@fontsource-variable/inter'
import { MotionGlobalConfig } from 'motion/react'
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { installDesktop, type TauriGlobal } from './activity/tauri'
import { initStore, tauriStore } from './runtime/store'
import { pageOf } from './runtime/page'
import { routeOf } from './routes'
import { quietWhileHidden, reportPaints } from './runtime/panel'
import { SoundLab } from './lab/SoundLab'
import { Notice } from './ui/Notice'
import { Settings } from './ui/Settings'
import { Recover } from './ui/Recover'
import './styles/tokens.css'
import './styles/app.css'

/** Resolves once the first screen is committed to the page. */
let rendered!: () => void
const firstScreen = new Promise<void>((r) => (rendered = r))

/** The card gallery (S10): dev only, loaded on demand, so a build never carries it. */
const CardsLab = import.meta.env.DEV ? lazy(() => import('./lab/Cards').then((m) => ({ default: m.CardsLab }))) : null

/** `#lab` opens the tester sound lab, `#cards` the card gallery in dev. Everything else is Hasu. */
function Root() {
  useEffect(() => rendered(), [])
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  const route = routeOf(hash, import.meta.env.DEV)
  if (route === 'cards' && CardsLab)
    return (
      <Suspense fallback={null}>
        <CardsLab />
      </Suspense>
    )
  return route === 'lab' ? <SoundLab /> : <App />
}

const tauri = (globalThis as { __TAURI__?: Partial<TauriGlobal> }).__TAURI__
const label = (globalThis as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__?.metadata?.currentWindow?.label
// Inter loads before the first render, so text never shows in a fallback font and then reflows.
const font = document.fonts?.load('400 14px "Inter Variable"').catch(() => {})

const page = pageOf(label)
if (page === 'notice') startNotice()
else if (page === 'settings') startSettings()
else startPanel()

/**
 * The Settings window (T34): no store and no tracker of its own; the shell owns the settings.
 * It is made hidden a moment after launch; once its rows are drawn (`settings_painted`) it
 * shows at once whenever asked.
 */
function startSettings() {
  document.documentElement.dataset.settings = ''
  const t = tauri as TauriGlobal
  const painted = () => void t.core.invoke('settings_painted').catch(() => {})
  void Promise.resolve(font).then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Recover>
          <Settings tauri={t} ready={painted} />
        </Recover>
      </StrictMode>,
    )
  })
}

/**
 * The notice window (T31): it only draws what the hidden panel sends. No store, no tracker,
 * no clock of its own, so it never writes Hasu's data.
 */
function startNotice() {
  document.documentElement.dataset.notice = ''
  quietWhileHidden(document, MotionGlobalConfig, (f) => requestAnimationFrame(() => f()))
  void Promise.resolve(font).then(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        {/* A notice that cannot draw goes away; its message still waits in the panel. */}
        <Recover fallback={<NoticeGone />}>
          <Notice tauri={tauri as Parameters<typeof Notice>[0]['tauri']} />
        </Recover>
      </StrictMode>,
    ),
  )
}

/**
 * The notice could not draw twice in a row: it goes, its message still waits in the panel. The
 * next message also goes at once, and the page starts fresh for the one after it.
 */
function NoticeGone() {
  useEffect(() => {
    const hide = () => void tauri?.core?.invoke('notice_hide').catch(() => {})
    hide()
    const off = tauri?.event?.listen('hasu://notice', () => {
      hide()
      location.reload()
    })
    return () => void off?.then((un) => un()).catch(() => {})
  }, [])
  return null
}

function startPanel() {
  // In the Tauri shell, the Mac tracker becomes `window.hasuDesktop` before Hasu subscribes.
  installDesktop()

  // The menu bar panel fades in only once a finished frame is painted (src-tauri/src/lib.rs), and
  // nothing animates while it is off screen.
  const core = tauri?.core
  if (core) {
    quietWhileHidden(document, MotionGlobalConfig, (f) => requestAnimationFrame(() => f()))
    reportPaints({
      doc: document,
      raf: (f) => requestAnimationFrame(() => f()),
      invoke: (cmd) => void core.invoke(cmd).catch(() => {}),
      ready: firstScreen,
    })
  }

  // In the Tauri shell, Hasu's data lives in SQLite; it is loaded before the first render.
  void Promise.all([initStore(core ? tauriStore(core) : undefined), font]).then(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Recover>
          <Root />
        </Recover>
      </StrictMode>,
    ),
  )
}
