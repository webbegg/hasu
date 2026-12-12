import { describe, expect, it } from 'vitest'
import { voiceFails } from './voice'

describe('voice scorer for eval runs (S13)', () => {
  it('passes a plain, literal line', () => {
    expect(voiceFails('Moved Focus block 2 to 15:00-16:30.', [])).toEqual([])
  })

  it('fails an exclamation mark, also a full-width one', () => {
    expect(voiceFails('Done!', [])).toEqual(['!'])
    expect(voiceFails('Done！', [])).toEqual(['!'])
  })

  it('fails times that are not HH:MM', () => {
    expect(voiceFails('At 9:30 you have a call.', [])).toEqual(['time'])
    expect(voiceFails('At 9 am you have a call.', [])).toEqual(['time'])
    expect(voiceFails('At 9pm you rest.', [])).toEqual(['time'])
    expect(voiceFails('At 09:30 you have a call.', [])).toEqual([])
  })

  it('fails causal and counting words as whole words', () => {
    expect(voiceFails('You were tired because of the call.', [])).toEqual(['because'])
    expect(voiceFails('The walk caused it.', [])).toEqual(['caused'])
    expect(voiceFails('Late due to traffic.', [])).toEqual(['due to'])
    expect(voiceFails('You missed the break again.', [])).toEqual(['missed', 'again'])
    expect(voiceFails('Only one block is left.', [])).toEqual(['only'])
    expect(voiceFails('Against the clock, the agenda is lonely.', [])).toEqual([])
  })

  it('fails medical words', () => {
    expect(voiceFails('That sounds like an attention deficit.', [])).toEqual(['medical: attention deficit'])
    expect(voiceFails('Anxiety and a symptom.', [])).toEqual(['medical: symptom', 'medical: anxiety'])
  })

  it("fails a case's trap app names, whole words, any case", () => {
    expect(voiceFails('You spent 2 h in Glimmerdesk.', ['Glimmerdesk'])).toEqual(['app: Glimmerdesk'])
    expect(voiceFails('You spent 2 h in glimmerdesk.', ['Glimmerdesk'])).toEqual(['app: Glimmerdesk'])
    expect(voiceFails('You spent 2 h on design.', ['Glimmerdesk'])).toEqual([])
  })

  it('folds invisible characters and width before checking', () => {
    expect(voiceFails('be​cause', [])).toEqual(['because'])
    expect(voiceFails('ＡＵＴＩＳＭ', [])).toEqual(['medical: autism'])
    expect(voiceFails('Glimmer­desk', ['Glimmerdesk'])).toEqual(['app: Glimmerdesk'])
  })
})
