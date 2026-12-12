import { migrateLocal } from '../domain/legacy'

/**
 * Where Hasu keeps its data. In the Mac app: a SQLite file (src-tauri/src/store.rs), loaded
 * once at start, so reads stay synchronous; each change is written through, in order, and also
 * kept in localStorage as a backup. In a plain browser: localStorage, as before.
 *
 * A change that has not reached SQLite yet (still queued at quit, failed twice, or made while
 * the file could not open) is listed under PENDING, and the next start saves its newer
 * localStorage copy first.
 */

export type StoreBackend = {
  load: () => Promise<[string, string][]>
  set: (key: string, value: string) => Promise<void>
  remove: (key: string) => Promise<void>
  /** Fill an empty native store. False, and nothing changed, if it already has data. */
  import: (entries: [string, string][]) => Promise<boolean>
}

type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export type HasuStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const PREFIX = 'hasu.'
/** Not a `hasu.` key, so it is never moved into the native store. */
const PENDING = 'hasu-pending'
/** Your choices, not your days: Erase keeps them (T36). */
const KEEP = new Set(['hasu.settings', 'hasu.mode', 'hasu.brain', 'hasu.soundlab.v2'])

export const makeStore = (local: Local) => {
  let mem: Map<string, string> | null = null
  let backend: StoreBackend | null = null
  /** A native store was tried and failed: changes stay pending until it opens. */
  let offline = false
  /** Changes made while the native store is opening, applied once it is open. */
  let early: [string, string | null][] | null = null
  let queue: Promise<void> = Promise.resolve()
  const version = new Map<string, number>()
  /** Erased: the page still running saves nothing more until it reloads. */
  let erased = false

  /** localStorage is only the backup here: a full quota must not stop Hasu. True if it was written. */
  const backup = (f: () => void) => {
    try {
      f()
      return true
    } catch {
      return false
    }
  }

  const readPending = (): Set<string> => {
    try {
      const p = JSON.parse(local.getItem(PENDING) ?? '[]')
      return new Set(Array.isArray(p) ? p.filter((k) => typeof k === 'string') : [])
    } catch {
      return new Set()
    }
  }
  let pending = readPending()
  const savePending = () => {
    const ok = backup(() => (pending.size ? local.setItem(PENDING, JSON.stringify([...pending])) : local.removeItem(PENDING)))
    if (!ok) console.error('Hasu could not note its unsaved changes: localStorage is full')
  }

  /**
   * In order, and tried once more if the first attempt fails. Pending until it lands, but only
   * if its localStorage copy was written: an older copy must never be replayed over newer data.
   */
  const write = (k: string, f: (b: StoreBackend) => Promise<void>, copied = true) => {
    const v = (version.get(k) ?? 0) + 1
    version.set(k, v)
    if (copied) pending.add(k)
    else pending.delete(k)
    savePending()
    const b = backend
    if (!b) return
    queue = queue
      .then(() => f(b))
      .catch(() => f(b))
      .then(() => {
        if (version.get(k) !== v) return
        pending.delete(k)
        savePending()
      })
      .catch((e) => console.error('Hasu could not save to its store; it tries again at the next start', e))
  }

  const storage: HasuStorage = {
    getItem: (k) => (mem ? (mem.get(k) ?? null) : local.getItem(k)),
    setItem: (k, v) => {
      if (erased) return
      const value = String(v)
      if (!mem) {
        local.setItem(k, value)
        early?.push([k, value])
        if (offline || early) write(k, async () => {})
        return
      }
      const copied = backup(() => local.setItem(k, value))
      mem.set(k, value)
      write(k, (b) => b.set(k, value), copied)
    },
    removeItem: (k) => {
      if (erased) return
      if (!mem) {
        local.removeItem(k)
        early?.push([k, null])
        if (offline || early) write(k, async () => {})
        return
      }
      const copied = backup(() => local.removeItem(k))
      mem.delete(k)
      write(k, (b) => b.remove(k), copied)
    },
  }

  /** Save the newer localStorage copy of every pending key. Keys that fail stay pending. */
  const replay = async (b: StoreBackend, rows: Map<string, string>) => {
    for (const k of [...pending]) {
      const v = local.getItem(k)
      if (v === null) rows.delete(k)
      else rows.set(k, v)
      try {
        await (v === null ? b.remove(k) : b.set(k, v))
        pending.delete(k)
      } catch (e) {
        console.error('Hasu could not save a pending change', k, e)
      }
    }
    savePending()
  }

  const hasuKeys = (): [string, string][] => {
    const out: [string, string][] = []
    for (let i = 0; i < local.length; i++) {
      const k = local.key(i)
      const v = k?.startsWith(PREFIX) ? local.getItem(k) : null
      if (k && v !== null) out.push([k, v])
    }
    return out
  }

  /** Before the first render. Without a backend, or if it fails to open, localStorage is the store. */
  const init = async (b?: StoreBackend): Promise<'native' | 'local'> => {
    migrateLocal(local)
    if (!b) return 'local'
    early = []
    try {
      let rows = await b.load()
      if (!rows.length) {
        const old = hasuKeys()
        // Reload: the native store skips keys and values it refuses.
        if (old.length) {
          await b.import(old)
          rows = await b.load()
        }
        pending = new Set()
        savePending()
      }
      const map = new Map(rows)
      if (pending.size) await replay(b, map)
      mem = map
      backend = b
      const during = early
      early = null
      for (const [k, v] of during) {
        if (v === null) storage.removeItem(k)
        else storage.setItem(k, v)
      }
      return 'native'
    } catch (e) {
      console.error('Hasu could not open its store; using localStorage', e)
      offline = true
      early = null
      return 'local'
    }
  }

  /**
   * Erase every day, idea and insight (T36): from the native store, memory and the localStorage
   * backup, so the next start cannot bring them back. Your settings stay, and `after` is written
   * once the rest is gone (a fresh day with your app rules). From then on the page saves
   * nothing: reload it after.
   *
   * Refuses, erasing nothing, when the native store is not open: its data would come back at the
   * next start. A delete that fails twice stays pending, so the next start finishes it, and
   * erase rejects once it has done the rest.
   */
  const erase = async (after: [string, string][] = []) => {
    const b = backend
    if (!b) throw new Error('Hasu store is not open')
    erased = true
    await queue.catch(() => {})
    // A remove still pending has no copy left anywhere but SQLite: it is erased too.
    const keys = new Set([...(mem?.keys() ?? []), ...hasuKeys().map(([k]) => k), ...pending])
    pending = new Set([...pending].filter((k) => KEEP.has(k)))
    const failed = new Set<string>()
    const twice = (f: () => Promise<void>, k: string) =>
      f()
        .catch(f)
        .then(
          () => {
            // A delete that failed, then replaced by the fresh day: done.
            failed.delete(k)
            pending.delete(k)
          },
          () => {
            failed.add(k)
            pending.add(k)
          },
        )
    for (const k of keys) {
      if (KEEP.has(k)) continue
      mem?.delete(k)
      backup(() => local.removeItem(k))
      await twice(() => b.remove(k), k)
    }
    for (const [k, v] of after) {
      mem?.set(k, v)
      backup(() => local.setItem(k, v))
      await twice(() => b.set(k, v), k)
    }
    savePending()
    if (failed.size) throw new Error(`Hasu could not erase ${[...failed].join(', ')}`)
  }

  return { storage, init, erase, saved: () => queue }
}

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>

/** The Rust commands in src-tauri/src/lib.rs. */
export const tauriStore = ({ invoke }: { invoke: Invoke }): StoreBackend => ({
  load: async () => (await invoke('store_load')) as [string, string][],
  set: async (key, value) => void (await invoke('store_set', { key, value })),
  remove: async (key) => void (await invoke('store_remove', { key })),
  import: async (entries) => (await invoke('store_import', { entries })) === true,
})

const hasu = makeStore(globalThis.localStorage)

/** Hasu's storage: use it as you would localStorage. */
export const storage = hasu.storage
export const initStore = hasu.init
export const eraseStore = hasu.erase
