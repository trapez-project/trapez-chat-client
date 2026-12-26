import { describe, expect, it } from 'vitest'
import type { HistoryOptions } from '../types/matrix'
import { inviteHistoryView } from './inviteHistory'

function options(over: Partial<HistoryOptions> = {}): HistoryOptions {
  return { choice: 'everything', mayChange: true, reach: 'past-and-future', blocker: null, ...over }
}

describe('inviteHistoryView', () => {
  it('asks the question in an encrypted channel somebody may change', () => {
    expect(inviteHistoryView(options())).toEqual({
      kind: 'choice',
      choice: 'everything',
      partialPast: false,
    })
  })

  it('starts on what the channel already does', () => {
    // Inviting somebody is not an occasion to change the rule for everybody
    // who comes after them.
    const view = inviteHistoryView(options({ choice: 'from-join' }))
    expect(view).toMatchObject({ kind: 'choice', choice: 'from-join' })
  })

  it('warns that part of the past is out of reach when the channel was closed', () => {
    // A key is marked when it is made with whether it may be passed on.
    // Keys made while the channel held its past back carry no such mark, so
    // reopening the channel does not reach them.
    expect(inviteHistoryView(options({ choice: 'from-join' })))
      .toMatchObject({ partialPast: true })
  })

  it('states the fact instead of asking, in a channel the server can read', () => {
    const view = inviteHistoryView(options({ reach: 'future-only' }))

    expect(view?.kind).toBe('statement')
    expect(view).toMatchObject({ text: expect.stringContaining('not encrypted') })
  })

  it('says so when this device cannot hand the keys over', () => {
    const view = inviteHistoryView(options({ blocker: 'device-not-verified' }))

    expect(view?.kind).toBe('statement')
    expect(view).toMatchObject({ text: expect.stringContaining('not verified') })
  })

  it('puts the unverified device before the choice, since the choice would not work', () => {
    // Both apply: an encrypted channel this person may change, on a device
    // that cannot build a key bundle. Offering the question would let
    // somebody pick an answer the engine then quietly declines to carry out.
    const view = inviteHistoryView(options({ mayChange: true, blocker: 'device-not-verified' }))
    expect(view?.kind).toBe('statement')
  })

  it('states the channel\'s rule when this person may not change it', () => {
    const view = inviteHistoryView(options({ mayChange: false, choice: 'from-join' }))

    expect(view?.kind).toBe('statement')
    expect(view).toMatchObject({ text: expect.stringContaining('moderator') })
  })

  it('says nothing at all until the channel is known', () => {
    expect(inviteHistoryView(null)).toBeNull()
  })
})
