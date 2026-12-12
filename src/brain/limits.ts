/** How long the server waits for Claude (S18). The client waits 5 s more, so the server's answer arrives first. */
export const BRAIN_TIMEOUT_MS = 25_000

/** Why Claude did not answer, as the server and the client both name it (S18). */
export type ErrorKind = 'timeout' | 'signedout' | 'limit' | 'malformed' | 'other'

/** The 502 body from `/api/brain`. `resetsAt` is epoch ms. */
export type ErrorBody = { error: string; kind: ErrorKind; resetsAt?: number }
