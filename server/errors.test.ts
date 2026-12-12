import { describe, expect, it } from 'vitest'
import { BrainFailure, errorBody, kindOf } from './errors'

const rate = (status: string, resetsAt?: number) => ({ type: 'rate_limit_event', rate_limit_info: { status, ...(resetsAt ? { resetsAt } : {}) } })
const assistant = (error?: string) => ({ type: 'assistant', message: { content: [] }, ...(error ? { error } : {}) })
const failed = { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['boom'] }
const unparsable = { type: 'result', subtype: 'success', is_error: false, result: 'not json {' }

describe('error kinds from SDK frames (S18, F78)', () => {
  it('a rejected rate_limit_event with resetsAt in seconds is limit, in ms', () => {
    expect(kindOf([rate('rejected', 1_765_000_000), failed], false)).toEqual({ kind: 'limit', resetsAt: 1_765_000_000_000 })
  })

  it('keeps a resetsAt that is already in ms', () => {
    expect(kindOf([rate('rejected', 1_765_000_000_000), failed], false)).toEqual({ kind: 'limit', resetsAt: 1_765_000_000_000 })
  })

  it('an allowed or allowed_warning event never sets limit', () => {
    expect(kindOf([rate('allowed', 1_765_000_000), failed], false)).toEqual({ kind: 'other' })
    expect(kindOf([rate('allowed_warning', 1_765_000_000), failed], false)).toEqual({ kind: 'other' })
  })

  it('an assistant rate_limit error without an event is limit without resetsAt', () => {
    expect(kindOf([assistant('rate_limit'), failed], false)).toEqual({ kind: 'limit' })
  })

  it('authentication_failed is signedout', () => {
    expect(kindOf([assistant('authentication_failed'), failed], false)).toEqual({ kind: 'signedout' })
  })

  it('limit wins over a timeout, and signedout over a timeout', () => {
    expect(kindOf([rate('rejected', 1_765_000_000)], true)).toEqual({ kind: 'limit', resetsAt: 1_765_000_000_000 })
    expect(kindOf([assistant('authentication_failed')], true)).toEqual({ kind: 'signedout' })
  })

  it('a timeout alone is timeout, also with no result frame (the iterator threw)', () => {
    expect(kindOf([failed], true)).toEqual({ kind: 'timeout' })
    expect(kindOf([assistant()], true)).toEqual({ kind: 'timeout' })
    expect(kindOf([], true)).toEqual({ kind: 'timeout' })
  })

  it('a result that does not parse as JSON is malformed', () => {
    expect(kindOf([assistant(), unparsable], false)).toEqual({ kind: 'malformed' })
  })

  it('anything else is other', () => {
    expect(kindOf([assistant('server_error'), failed], false)).toEqual({ kind: 'other' })
    expect(kindOf([], false)).toEqual({ kind: 'other' })
  })
})

describe('the 502 body (S18)', () => {
  it('carries error, kind and resetsAt when there is one', () => {
    expect(errorBody(new BrainFailure('limit hit', { kind: 'limit', resetsAt: 5 }))).toEqual({ error: 'limit hit', kind: 'limit', resetsAt: 5 })
    expect(errorBody(new BrainFailure('slow', { kind: 'timeout' }))).toEqual({ error: 'slow', kind: 'timeout' })
  })

  it('makes any other error other, and keeps the message short', () => {
    expect(errorBody(new Error('x'.repeat(400)))).toEqual({ error: 'x'.repeat(300), kind: 'other' })
    expect(errorBody('plain')).toEqual({ error: 'plain', kind: 'other' })
  })
})
