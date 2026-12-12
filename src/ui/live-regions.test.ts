import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * S5: one Announcer speaks; History and anything that changes with the clock stay silent. Only the
 * Announcer and two one-shot toasts may be live, and each carries `data-announce`.
 */

const src = fileURLToPath(new URL('../', import.meta.url))
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.tsx') && !p.endsWith('.test.tsx') ? [p] : []
  })
const files = walk(src).map((p) => ({ f: p.slice(src.length), text: readFileSync(p, 'utf8') }))
/** Every JSX opening tag that has `attr`, with its file. */
const tagsWith = (attr: RegExp) =>
  // Arrows in props (`() => x`) would end the tag early: read them as `=:`.
  files.flatMap(({ f, text }) => [...text.replaceAll('=>', '=:').matchAll(/<[\w.]+\s[^<>]*?>/g)].map((m) => ({ f, tag: m[0] })).filter((t) => attr.test(t.tag)))

describe('live regions', () => {
  it('aria-live="polite" only on the allowed regions, each with data-announce', () => {
    const polite = tagsWith(/aria-live="polite"/)
    expect(polite.filter((t) => !/data-announce/.test(t.tag)).map((t) => t.f)).toEqual([])
    expect(polite.map((t) => t.f).sort()).toEqual(['ui/Announcer.tsx', 'ui/Focus.tsx', 'ui/GoThrough.tsx'])
  })

  it('History is a log that does not speak', () => {
    const logs = tagsWith(/role="log"/)
    expect(logs.length).toBeGreaterThan(0)
    expect(logs.filter((t) => !/aria-live="off"/.test(t.tag)).map((t) => t.f)).toEqual([])
  })

  it('role="status" and role="alert" only on data-announce elements', () => {
    expect(tagsWith(/role="(status|alert)"/).filter((t) => !/data-announce/.test(t.tag)).map((t) => t.f)).toEqual([])
  })

  it('the App mounts exactly one Announcer (F108)', () => {
    const app = files.find((x) => x.f === 'App.tsx')!.text
    expect(app.match(/<Announcer\b/g)?.length).toBe(1)
  })
})
