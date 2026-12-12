import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The repo root, from this file's place (src/brain/eval), not from wherever the run started. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/**
 * Where a live eval writes a file (S4): `eval-runs/<name>` in the repo root, a gitignored folder,
 * never the root itself. An override (an env variable at the call site) wins.
 */
export const evalOut = (name: string, override?: string): string => {
  if (override) return override
  const dir = join(ROOT, 'eval-runs')
  mkdirSync(dir, { recursive: true })
  return join(dir, name)
}
