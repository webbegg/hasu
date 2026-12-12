import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { pageOf } from './page'

const root = fileURLToPath(new URL('../..', import.meta.url))

/** Every source file under `src`, tests left out. */
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return sources(p)
    return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : []
  })

/** The commands the shell registers, by name (`generate_handler!` in lib.rs). */
const registered = () => {
  const lib = readFileSync(join(root, 'src-tauri/src/lib.rs'), 'utf8')
  // To the list's own end, `])`, so an attribute inside it (`#[cfg(...)]`) does not cut it short.
  const list = lib.match(/generate_handler!\[([\s\S]*?)\]\s*\)/)?.[1] ?? ''
  const names = list.replace(/#\[[^\]]*\]/g, '').split(',')
  return new Set(names.map((s) => s.trim().split('::').pop()!).filter(Boolean))
}

describe('the pages and the shell agree', () => {
  it('every command a page invokes is one the shell registers', () => {
    const known = registered()
    expect(known.size).toBeGreaterThan(20)
    const asked = new Set(sources(join(root, 'src')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/invoke(?:\?\.)?\(\s*['"]([a-z_]+)['"]/g)].map((m) => m[1])))
    expect(asked.size).toBeGreaterThan(20)
    // Optional calls count too: `invoke?.('haptic')` (review R3-001).
    expect(asked.has('haptic')).toBe(true)
    expect(known.has('notice_current')).toBe(true)
    expect([...asked].filter((c) => !known.has(c))).toEqual([])
  })

  it('each window draws its own page: the notice, Settings, and the panel for anything else', () => {
    expect(pageOf('notice')).toBe('notice')
    expect(pageOf('settings')).toBe('settings')
    expect(pageOf('main')).toBe('panel')
    // In a browser there is no window label: Hasu itself.
    expect(pageOf(undefined)).toBe('panel')
  })
})
