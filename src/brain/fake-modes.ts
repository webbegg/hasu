/** What the dev-only fake brain can do (S17), picked in the TEST bar. */
export const FAKE_MODES = ['ok', 'slow', 'hang', 'malformed', 'limit', 'signedout'] as const

export type FakeMode = (typeof FAKE_MODES)[number]
