import { describe, expect, it } from 'vitest'
import { activityRules } from '../domain/signals'
import { EMPTY_ACTIVITY } from '../domain/activity'
import { initialState, reduce } from '../domain/machine'
import { at } from '../domain/time'
import { FEED_SCENES, toEvent } from './feed'

describe('toEvent: the tracker contract', () => {
  const t = new Date(2026, 10, 30, 9, 30).getTime()

  it('turns epoch ms into the minute of the day', () => {
    expect(toEvent({ t: 'app', time: t, app: ' Code ' })).toEqual({ t: 'app', at: at('09:30'), app: 'Code' })
    expect(toEvent({ t: 'idle', time: t, seconds: 400 })).toEqual({ t: 'idle', at: at('09:30'), seconds: 400 })
    expect(toEvent({ t: 'lock', time: t })).toEqual({ t: 'lock', at: at('09:30') })
  })

  it('drops what does not fit', () => {
    expect(toEvent({ t: 'app', time: t, app: '' })).toBeNull()
    expect(toEvent({ t: 'idle', time: Number.NaN, seconds: 3 })).toBeNull()
    expect(toEvent({ t: 'title', time: t } as never)).toBeNull()
  })
})

describe('the TEST scenes each make Hasu speak', () => {
  it.each(FEED_SCENES.map((x) => [x.label, x] as const))('%s', (_label, scene) => {
    const s = reduce({ ...initialState(at(scene.at)), learned: {}, activity: EMPTY_ACTIVITY }, { type: 'activity', events: scene.events })
    expect(activityRules(s)).toHaveLength(1)
  })
})
