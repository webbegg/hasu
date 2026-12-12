import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { query, type CanUseTool, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { SYSTEM_PROMPT, WIRE_SCHEMA } from '../src/brain/wire.ts'
import { BRAIN_TIMEOUT_MS } from '../src/brain/limits.ts'
import { BrainFailure, kindOf } from './errors.ts'

/**
 * Hasu's brain, spike version: one Claude Agent SDK call per message, signed
 * in with the user's own Claude plan through the local Claude Code login.
 * No tools, no settings, no memory files: the model only returns the wire.
 */

const MODEL = process.env.HASU_MODEL ?? 'haiku'

/** Only what the Claude Code binary needs to find its login. */
const env = () => {
  const keep = ['HOME', 'PATH', 'LANG', 'USER', 'SHELL', 'TMPDIR', 'CLAUDE_CONFIG_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR', 'TZ']
  const out: Record<string, string> = {}
  for (const k of keep) if (process.env[k]) out[k] = process.env[k]!
  return {
    ...out,
    DISABLE_TELEMETRY: '1',
    DISABLE_ERROR_REPORTING: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
    // 1024 was cut off by answers with a card (live eval, 2 of 4). The wire still keeps "say" short.
    CLAUDE_CODE_MAX_OUTPUT_TOKENS: '2048',
  }
}

const noTools: CanUseTool = async () => ({ behavior: 'deny', message: 'Hasu has no tools.' })

type Result = { type?: string; subtype?: string; is_error?: boolean; result?: string; structured_output?: unknown; errors?: string[] }

export type Thought = { wire: unknown; ms: number }

export async function think(text: string, context: string, signal?: AbortSignal): Promise<Thought> {
  const started = performance.now()
  const cwd = await mkdtemp(join(tmpdir(), 'hasu-brain-'))
  const abort = new AbortController()
  const timer = AbortSignal.timeout(BRAIN_TIMEOUT_MS)
  const stop = AbortSignal.any([timer, ...(signal ? [signal] : [])])
  // Every frame until the result, so a failure can be named from what the SDK showed (S18).
  const frames: unknown[] = []
  const fail = (message: string) => new BrainFailure(message, kindOf(frames, timer.aborted))
  const onStop = () => abort.abort()
  stop.addEventListener('abort', onStop, { once: true })
  const options: Options = {
    abortController: abort,
    cwd,
    model: MODEL,
    tools: [],
    settingSources: [],
    skills: [],
    strictMcpConfig: true,
    permissionMode: 'default',
    canUseTool: noTools,
    maxTurns: 3,
    persistSession: false,
    thinking: { type: 'disabled' },
    systemPrompt: { type: 'custom', prompt: SYSTEM_PROMPT, snapshot: false },
    outputFormat: { type: 'json_schema', schema: WIRE_SCHEMA as unknown as Record<string, unknown> },
    env: env(),
  }
  try {
    let final: Result | undefined
    for await (const m of query({ prompt: `${context}\n\nUser message:\n${text}`, options }) as AsyncIterable<SDKMessage>) {
      frames.push(m)
      const frame = m as unknown as Result
      if (frame.type === 'result') {
        final = frame
        break
      }
    }
    if (stop.aborted) throw fail(`no answer within ${BRAIN_TIMEOUT_MS / 1000} s`)
    if (!final) throw fail('Claude Code ended without an answer')
    if (final.is_error || final.subtype !== 'success') throw fail(final.errors?.join('; ') || final.result || final.subtype || 'unknown error')
    const wire = final.structured_output ?? JSON.parse(final.result ?? 'null')
    return { wire, ms: Math.round(performance.now() - started) }
  } catch (e) {
    // Any throw, also from the SDK iterator after an abort, leaves with a kind (F127).
    if (e instanceof BrainFailure) throw e
    throw fail(e instanceof Error ? e.message : String(e))
  } finally {
    stop.removeEventListener('abort', onStop)
    abort.abort()
    await rm(cwd, { recursive: true, force: true }).catch(() => {})
  }
}
