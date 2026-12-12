import { describe, expect, it } from 'vitest'
import { headerLine } from './status'

describe('the line next to the lotus (T37)', () => {
  it('says what Hasu is doing while it works', () => {
    expect(headerLine({ status: 'working', activity: 'Reading GitHub, Slack and Jira' }, 'Focus')).toBe('Reading GitHub, Slack and Jira')
  })

  it("shows the block's mode otherwise, and while Hasu only types", () => {
    expect(headerLine({ status: 'idle' }, 'Focus')).toBe('Focus')
    expect(headerLine({ status: 'working' }, 'Focus')).toBe('Focus')
    expect(headerLine({ status: 'idle', activity: 'Reading' }, '')).toBe('')
  })
})
