import { useEffect } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import { afterErase } from '../domain/live'
import { eraseStore, storage } from './store'

/**
 * Erase from the Settings window (T36). The panel does it, since its store also keeps a backup
 * copy that the next start would bring back (src/runtime/store.ts); the shell only passes it on
 * (src-tauri/src/data.rs).
 */

/** The Settings window → the panel, through the shell. */
export const ERASE_EVENT = 'hasu://erase'
const DAY_KEY = 'hasu.day'

/**
 * What Erase writes after: empty memory and ideas, so Hasu starts with nothing (not the made-up
 * first-run history), and a fresh day with your choices when one was saved.
 */
export const keptAfterErase = (rawDay: string | null, d: Date): [string, string][] => {
  const fresh = afterErase(rawDay, d)
  return [
    ...(fresh ? [[DAY_KEY, fresh] as [string, string]] : []),
    ['hasu.journal', '[]'],
    ['hasu.ideas', JSON.stringify({ topics: [], ideas: [] })],
  ]
}

/**
 * Erase, tell the window how it went (waiting up to `wait` ms for it to hear), then start
 * fresh. After `erase` the page saves nothing, so it always starts fresh.
 */
export const eraseThenFresh = async (erase: () => Promise<void>, tell: (ok: boolean) => void | Promise<void>, reload: () => void, wait = 500) => {
  let ok = true
  try {
    await erase()
  } catch {
    ok = false
  }
  let t: ReturnType<typeof setTimeout> | undefined
  await Promise.race([Promise.resolve(tell(ok)).catch(() => {}), new Promise<void>((done) => (t = setTimeout(done, wait)))])
  clearTimeout(t)
  reload()
}

const tauriOf = () => (globalThis as { __TAURI__?: Partial<TauriGlobal> }).__TAURI__

export function useErase() {
  useEffect(() => {
    const tauri = tauriOf()
    const core = tauri?.core
    if (!core || !tauri.event) return
    const off = tauri.event.listen(ERASE_EVENT, () => {
      // Your app rules, private apps, your day and sound stay, in a fresh day. Nothing else.
      const kept = keptAfterErase(storage.getItem(DAY_KEY), new Date())
      void eraseThenFresh(
        () => eraseStore(kept),
        (ok) => core.invoke('data_erased', { ok }).then(() => {}),
        () => location.reload(),
      )
    })
    return () => void off.then((un) => un()).catch(() => {})
  }, [])
}
