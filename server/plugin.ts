import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { fakeMode, fakeReply } from './fake.ts'
import { errorBody } from './errors.ts'

const MAX_BODY = 32 * 1024

const body = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let data = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      data += chunk
      if (data.length > MAX_BODY) reject(new Error('body too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })

/**
 * Dev-server only: POST /api/brain {text, context} -> {wire, ms}.
 * The SDK loads on the first call, so tests and builds never touch it.
 */
export const hasuBrain = (): Plugin => ({
  name: 'hasu-brain',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/api/brain', async (req, res) => {
      const send = (status: number, payload: unknown) => {
        res.statusCode = status
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(payload))
      }
      if (req.method !== 'POST') return send(405, { error: 'POST only' })
      const abort = new AbortController()
      res.on('close', () => abort.abort())
      try {
        const { text, context } = JSON.parse(await body(req)) as { text?: unknown; context?: unknown }
        if (typeof text !== 'string' || typeof context !== 'string' || !text.trim()) return send(400, { error: 'text and context are required' })
        // The fake brain (S17): dev only, behind HASU_BRAIN_FAKE=1, never calls the SDK.
        const fake = fakeMode(req.headers['x-hasu-fake'], process.env)
        if (fake) {
          const reply = fakeReply(fake, Date.now())
          if (reply.delayMs === null) return
          if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs!))
          if (!res.writableEnded && !abort.signal.aborted) send(reply.status, reply.body)
          return
        }
        const { think } = await import('./brain.ts')
        send(200, await think(text, context, abort.signal))
      } catch (e) {
        const out = errorBody(e)
        server.config.logger.warn(`[hasu-brain] ${out.kind}: ${out.error}`)
        if (!res.writableEnded) send(502, out)
      }
    })
  },
})
