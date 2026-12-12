/**
 * Data written before the app was renamed. It is the only place the old name is still spelled
 * out: the old key prefix and message author are read once and turned into the new ones, so a
 * person's saved days, ideas and settings carry over. (The Mac app's database is moved by
 * src-tauri/src/legacy.rs.)
 */

/** The old key prefix of every localStorage key, and of every key in the old SQLite file. */
export const LEGACY_PREFIX = 'keel.'
/** The old name as a value: the `from` of a message written by Hasu, the id of the sound family. */
export const LEGACY_NAME = 'keel'

const PREFIX = 'hasu.'

type Local = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>

/**
 * Once: when no `hasu.*` key exists, copy each old key to its new name. The old copy stays, as a
 * fallback. Returns how many keys it copied.
 */
export const migrateLocal = (local: Local): number => {
  const old: [string, string][] = []
  for (let i = 0; i < local.length; i++) {
    const k = local.key(i)
    if (k?.startsWith(PREFIX)) return 0
    const v = k?.startsWith(LEGACY_PREFIX) ? local.getItem(k) : null
    if (k && v !== null) old.push([k, v])
  }
  for (const [k, v] of old) local.setItem(PREFIX + k.slice(LEGACY_PREFIX.length), v)
  return old.length
}

/** A saved name (author, sound family): the old name is `hasu`. */
export const modernName = <T extends string>(name: T): T | 'hasu' => (name === LEGACY_NAME ? 'hasu' : name)
