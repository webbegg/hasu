import { describe, expect, it } from 'vitest'
import { makeStore, tauriStore, type StoreBackend } from './store'

/** A localStorage stand-in. */
const local = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
    m,
  }
}

/** The native SQLite store as the webview sees it. */
const native = (
  rows: Record<string, string> = {},
  opts: { failLoad?: boolean; failSet?: number; hangSet?: boolean; skip?: string[] } = {},
  db = new Map(Object.entries(rows)),
) => {
  const log: string[] = []
  let failSet = opts.failSet ?? 0
  const backend: StoreBackend = {
    load: async () => {
      if (opts.failLoad) throw new Error('no db')
      return [...db]
    },
    set: async (k, v) => {
      if (opts.hangSet) return new Promise<void>(() => {})
      if (failSet-- > 0) throw new Error('busy')
      log.push(`set ${k}`)
      db.set(k, v)
    },
    remove: async (k) => {
      log.push(`remove ${k}`)
      db.delete(k)
    },
    import: async (entries) => {
      if (db.size) return false
      log.push(`import ${entries.map(([k]) => k).join(',')}`)
      for (const [k, v] of entries) if (!opts.skip?.includes(k)) db.set(k, v)
      return true
    },
  }
  return { backend, db, log }
}

describe('store', () => {
  it('without the desktop app it is plain localStorage', async () => {
    const l = local({ 'hasu.day': 'a' })
    const s = makeStore(l)
    expect(await s.init()).toBe('local')
    expect(s.storage.getItem('hasu.day')).toBe('a')
    s.storage.setItem('hasu.day', 'b')
    expect(l.m.get('hasu.day')).toBe('b')
  })

  it('reads every key from the native store once, at start', async () => {
    const n = native({ 'hasu.day': 'from-db' })
    const s = makeStore(local({ 'hasu.day': 'from-webkit' }))
    expect(await s.init(n.backend)).toBe('native')
    expect(s.storage.getItem('hasu.day')).toBe('from-db')
    expect(s.storage.getItem('hasu.none')).toBeNull()
  })

  it('moves the hasu keys from localStorage into an empty native store, once', async () => {
    const n = native()
    const l = local({ 'hasu.day': 'd', 'hasu.journal': '[]', 'other.app': 'x' })
    const s = makeStore(l)
    await s.init(n.backend)
    expect(n.log).toEqual(['import hasu.day,hasu.journal'])
    expect(s.storage.getItem('hasu.journal')).toBe('[]')
    expect(l.m.get('hasu.day')).toBe('d') // the old copy stays as a fallback
  })

  it('writes go to the native store in order, and to localStorage as a backup', async () => {
    const n = native({ 'hasu.day': 'a' })
    const l = local()
    const s = makeStore(l)
    await s.init(n.backend)
    s.storage.setItem('hasu.day', 'b')
    s.storage.setItem('hasu.mode', 'mock')
    s.storage.removeItem('hasu.mode')
    expect(s.storage.getItem('hasu.day')).toBe('b')
    expect(s.storage.getItem('hasu.mode')).toBeNull()
    await s.saved()
    expect(n.log).toEqual(['set hasu.day', 'set hasu.mode', 'remove hasu.mode'])
    expect(n.db.get('hasu.day')).toBe('b')
    expect(l.m.get('hasu.day')).toBe('b')
  })

  it('erase (T36): every day, idea and insight goes, from the store and from the backup; your settings stay, and nothing comes back', async () => {
    const n = native({ 'hasu.day': 'd', 'hasu.journal': '[]', 'hasu.ideas': 'i', 'hasu.settings': 's', 'hasu.mode': 'real' })
    const l = local({ 'hasu.day': 'old', 'hasu.insights': 'only-here', 'hasu-pending': '["hasu.day"]', 'other.app': 'x' })
    const s = makeStore(l)
    await s.init(n.backend)
    await s.erase()
    expect([...n.db.keys()].sort()).toEqual(['hasu.mode', 'hasu.settings'])
    expect([...l.m.keys()].sort()).toEqual(['other.app'])
    expect(s.storage.getItem('hasu.day')).toBeNull()
    expect(s.storage.getItem('hasu.settings')).toBe('s')
    // The page still running saves nothing after it.
    s.storage.setItem('hasu.day', 'late')
    await s.saved()
    expect(n.db.has('hasu.day')).toBe(false)
    expect(l.m.has('hasu.day')).toBe(false)
    // The next start finds no day.
    const again = makeStore(l)
    await again.init(n.backend)
    expect(again.storage.getItem('hasu.day')).toBeNull()
    expect(again.storage.getItem('hasu.insights')).toBeNull()
  })

  it('erase writes what you keep after it (your app rules, in a fresh day), and it is saved', async () => {
    const n = native({ 'hasu.day': 'old' })
    const s = makeStore(local())
    await s.init(n.backend)
    await s.erase([['hasu.day', 'fresh']])
    expect(n.db.get('hasu.day')).toBe('fresh')
    expect(s.storage.getItem('hasu.day')).toBe('fresh')
  })

  it('a delete that failed twice is erased at the next start, and erase says it failed', async () => {
    const n = native({ 'hasu.day': 'd', 'hasu.ideas': 'i' })
    const remove = n.backend.remove
    n.backend.remove = async (k) => {
      if (k === 'hasu.day') throw new Error('busy')
      return remove(k)
    }
    const l = local()
    const s = makeStore(l)
    await s.init(n.backend)
    await expect(s.erase()).rejects.toThrow()
    // The others still went.
    expect(n.db.has('hasu.ideas')).toBe(false)
    n.backend.remove = remove
    const next = makeStore(l)
    await next.init(n.backend)
    expect(next.storage.getItem('hasu.day')).toBeNull()
    expect(n.db.has('hasu.day')).toBe(false)
  })

  it('erase also finishes a remove still pending, and a failed delete that the fresh day then replaced is not a failure', async () => {
    const n = native({ 'hasu.ideas': 'i', 'hasu.day': 'd' })
    const l = local({ 'hasu-pending': '["hasu.ideas"]' })
    const s = makeStore(l)
    // The pending remove of hasu.ideas is not replayed at start in this stand-in: its delete fails once.
    const remove = n.backend.remove
    let first = true
    n.backend.remove = async (k) => {
      if (k === 'hasu.ideas' && first) {
        first = false
        throw new Error('busy')
      }
      if (k === 'hasu.day') throw new Error('busy')
      return remove(k)
    }
    await s.init(n.backend)
    await s.erase([['hasu.day', 'fresh']])
    expect(n.db.has('hasu.ideas')).toBe(false)
    expect(n.db.get('hasu.day')).toBe('fresh')
    expect(l.m.get('hasu-pending')).toBeUndefined()
  })

  it('without the native store open, erase refuses and erases nothing: the next start would bring it all back', async () => {
    const l = local({ 'hasu.day': 'd' })
    const s = makeStore(l)
    await s.init(native({}, { failLoad: true }).backend)
    await expect(s.erase()).rejects.toThrow()
    expect(l.m.get('hasu.day')).toBe('d')
  })

  it('a failed write is tried again', async () => {
    const n = native({}, { failSet: 1 })
    const s = makeStore(local())
    await s.init(n.backend)
    s.storage.setItem('hasu.day', 'b')
    await s.saved()
    expect(n.db.get('hasu.day')).toBe('b')
  })

  it('after the move, memory holds what the native store kept, not what it skipped', async () => {
    const n = native({}, { skip: ['hasu.huge'] })
    const s = makeStore(local({ 'hasu.day': 'd', 'hasu.huge': 'x' }))
    await s.init(n.backend)
    expect(s.storage.getItem('hasu.day')).toBe('d')
    expect(s.storage.getItem('hasu.huge')).toBeNull()
  })

  it('a write that failed twice is saved on the next start', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old']])
    const first = makeStore(l)
    await first.init(native({}, { failSet: 2 }, db).backend)
    first.storage.setItem('hasu.day', 'new')
    await first.saved()
    expect(db.get('hasu.day')).toBe('old')
    const next = makeStore(l)
    await next.init(native({}, {}, db).backend)
    expect(next.storage.getItem('hasu.day')).toBe('new')
    expect(db.get('hasu.day')).toBe('new')
  })

  it('writes still queued when Hasu quits are saved on the next start', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old'], ['hasu.mode', 'real']])
    const first = makeStore(l)
    await first.init(native({}, { hangSet: true }, db).backend)
    first.storage.setItem('hasu.day', 'new')
    first.storage.removeItem('hasu.mode')
    const next = makeStore(l)
    await next.init(native({}, {}, db).backend)
    expect(db.get('hasu.day')).toBe('new')
    expect(db.has('hasu.mode')).toBe(false)
    expect(next.storage.getItem('hasu.mode')).toBeNull()
  })

  it('changes made while the native store could not open are saved once it opens', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old']])
    const first = makeStore(l)
    expect(await first.init(native({}, { failLoad: true }, db).backend)).toBe('local')
    first.storage.setItem('hasu.day', 'offline')
    const next = makeStore(l)
    await next.init(native({}, {}, db).backend)
    expect(db.get('hasu.day')).toBe('offline')
  })

  it('an earlier save landing does not clear a newer change still queued', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old']])
    let calls = 0
    const n = native({}, {}, db)
    const slow: StoreBackend = {
      ...n.backend,
      set: (k, v) => (++calls === 1 ? n.backend.set(k, v) : new Promise<void>(() => {})),
    }
    const first = makeStore(l)
    await first.init(slow)
    first.storage.setItem('hasu.day', 'a')
    first.storage.setItem('hasu.day', 'b')
    await new Promise((r) => setTimeout(r, 0))
    expect(db.get('hasu.day')).toBe('a')
    const next = makeStore(l)
    await next.init(native({}, {}, db).backend)
    expect(db.get('hasu.day')).toBe('b')
  })

  it('a backup copy that could not be written is never replayed over newer data', async () => {
    const l = local({ 'hasu.day': 'stale' })
    const db = new Map([['hasu.day', 'stale']])
    const first = makeStore(l)
    await first.init(native({}, { hangSet: true }, db).backend)
    const setItem = l.setItem
    l.setItem = (k, v) => {
      if (k === 'hasu.day') throw new Error('QuotaExceededError')
      setItem(k, v)
    }
    first.storage.setItem('hasu.day', 'newest-but-only-in-memory')
    l.setItem = setItem
    db.set('hasu.day', 'newer-in-db')
    const next = makeStore(l)
    await next.init(native({}, {}, db).backend)
    expect(db.get('hasu.day')).toBe('newer-in-db')
    expect(next.storage.getItem('hasu.day')).toBe('newer-in-db')
  })

  it('a change made while the store is still opening is saved', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old']])
    let open!: () => void
    const n = native({}, {}, db)
    const gated: StoreBackend = { ...n.backend, load: () => new Promise((r) => (open = () => r([...db]))) }
    const s = makeStore(l)
    const ready = s.init(gated)
    s.storage.setItem('hasu.day', 'early')
    open()
    await ready
    expect(s.storage.getItem('hasu.day')).toBe('early')
    await s.saved()
    expect(db.get('hasu.day')).toBe('early')
  })

  it('a replay that fails stays pending for the start after', async () => {
    const l = local()
    const db = new Map([['hasu.day', 'old']])
    const first = makeStore(l)
    await first.init(native({}, { hangSet: true }, db).backend)
    first.storage.setItem('hasu.day', 'new')
    await makeStore(l).init(native({}, { failSet: 9 }, db).backend)
    expect(db.get('hasu.day')).toBe('old')
    await makeStore(l).init(native({}, {}, db).backend)
    expect(db.get('hasu.day')).toBe('new')
  })

  it('an unreadable pending list is ignored', async () => {
    const l = local({ 'hasu-pending': '{not json' })
    const s = makeStore(l)
    expect(await s.init(native({ 'hasu.day': 'a' }).backend)).toBe('native')
    expect(s.storage.getItem('hasu.day')).toBe('a')
  })

  it('in a plain browser a full localStorage still reports the error, as before', async () => {
    const l = local()
    l.setItem = () => {
      throw new Error('QuotaExceededError')
    }
    const s = makeStore(l)
    await s.init()
    expect(() => s.storage.setItem('hasu.day', 'x')).toThrow('QuotaExceededError')
  })

  it('if the native store cannot open, Hasu keeps working on localStorage', async () => {
    const l = local({ 'hasu.day': 'a' })
    const s = makeStore(l)
    expect(await s.init(native({}, { failLoad: true }).backend)).toBe('local')
    expect(s.storage.getItem('hasu.day')).toBe('a')
  })
})

describe('tauriStore', () => {
  it('calls the Rust commands with their arguments', async () => {
    const calls: [string, unknown][] = []
    const b = tauriStore({
      invoke: async (cmd, args) => {
        calls.push([cmd, args])
        return cmd === 'store_load' ? [['hasu.day', 'a']] : cmd === 'store_import' ? true : null
      },
    })
    expect(await b.load()).toEqual([['hasu.day', 'a']])
    await b.set('hasu.day', 'b')
    await b.remove('hasu.day')
    expect(await b.import([['hasu.day', 'c']])).toBe(true)
    expect(calls).toEqual([
      ['store_load', undefined],
      ['store_set', { key: 'hasu.day', value: 'b' }],
      ['store_remove', { key: 'hasu.day' }],
      ['store_import', { entries: [['hasu.day', 'c']] }],
    ])
  })
})
