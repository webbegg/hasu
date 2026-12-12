import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * Hasu's copy rules in code (S3, AGENTS.md): literal English, exact 24-hour times, no idioms, no `!`.
 * Scans every string literal, template literal text and JSX text, through the TypeScript parser, so an
 * identifier such as `const soon` is not copy. The approach (parse the source, scan the literals) is
 * the one OpenMausBot's `src/locales/vocabulary.test.ts` uses; no code is taken from it.
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
// Every source file under src, not only the four folders S3 names (review R3-003): the brain's
// lines, the lab and the shell starters show text too.
const SCANNED = ['src']
// The eval voice scorer (S13) lists the words the rules forbid, to find them in Claude's answers; it shows nothing.
const EVAL_ONLY = [join('src', 'brain', 'eval', 'voice.ts')]

const RULES: ReadonlyArray<readonly [string, RegExp]> = [
  // Any "!" that ends a word or follows a space, also "!!"; not "!=" or "!important".
  ['a sentence ending in "!"', /!+(?=\s|$|['"’”)\]])/u],
  ['"soon"', /\bsoon\b/i],
  ['"a bit"', /\ba\s+bit\b/i],
  ['"because"', /\bbecause\b/i],
  ['an am/pm time', /\b\d{1,2} ?(?:am|pm)\b/i],
  ['an idiom', /\b(?:on\s+track|heads\s+up|no\s+worries|piece\s+of\s+cake|hang\s+in\s+there|you\s+got\s+this|take\s+it\s+easy|in\s+a\s+sec)\b/i],
]

const sources = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return sources(path)
    return /\.tsx?$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name) && !EVAL_ONLY.includes(path) ? [path] : []
  })

type Text = { file: string; line: number; text: string }

/** Every piece of text a person could read in one file: string literals, template text, JSX text. */
const textsOf = (file: string, code: string): Text[] => {
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: Text[] = []
  const push = (node: ts.Node, text: string) => out.push({ file, line: src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1, text })
  const visit = (node: ts.Node): void => {
    // Where a module comes from is not copy.
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) return
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) push(node, node.text)
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) push(node, node.text)
    else if (ts.isJsxText(node) && node.text.trim()) push(node, node.text)
    ts.forEachChild(node, visit)
  }
  visit(src)
  return out
}

const breaks = (texts: Text[]) =>
  texts.flatMap((t) => RULES.filter(([, re]) => re.test(t.text)).map(([rule]) => `${t.file}:${t.line} ${rule}: ${JSON.stringify(t.text)}`))

describe('copy rules (S3)', () => {
  it('no string Hasu can show breaks the copy rules', () => {
    const texts = SCANNED.flatMap(sources).flatMap((file) => textsOf(relative(ROOT, join(ROOT, file)), readFileSync(join(ROOT, file), 'utf8')))
    expect(texts.length).toBeGreaterThan(500)
    expect(breaks(texts)).toEqual([])
  })

  it('each rule catches what it is for, and identifiers are not copy', () => {
    const code = [
      'const soon = 1',
      'const a = "Done!"',
      'const b = `late because ${x}`',
      'const c = <p>Back in a sec.</p>',
      "const d = 'At 3pm.'",
      "const e = 'A bit later. You are on track.'",
      "const f = x !== y ? 'Soon.' : 'Heads up'",
      "import { y } from './because'",
      "const ok = 'Not done. At 15:00. Leave now.'",
    "const g = 'Done!!'",
    "const h = 'Go !'",
    "const i = 'a !== b, color: red !important'",
    ].join('\n')
    expect(breaks(textsOf('x.tsx', code)).map((b) => b.split(': ')[0])).toEqual([
      'x.tsx:2 a sentence ending in "!"',
      'x.tsx:3 "because"',
      'x.tsx:4 an idiom',
      'x.tsx:5 an am/pm time',
      'x.tsx:6 "a bit"',
      'x.tsx:6 an idiom',
      'x.tsx:7 "soon"',
      'x.tsx:7 an idiom',
      'x.tsx:10 a sentence ending in "!"',
      'x.tsx:11 a sentence ending in "!"',
    ])
  })
})
