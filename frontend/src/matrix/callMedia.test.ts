import { describe, expect, it } from 'vitest'
import { ConnectionState } from 'livekit-client'
import { IDLE_STATE, choicesFrom, statusOf } from './callMedia'

// The rest of this module wraps LiveKit's `Room` and is covered by the browser
// suite; see the note in vitest.config.ts. What is ours is the translation
// from a connection state into something a person can read, and the state the
// interface starts from.

describe('the devices offered to choose from', () => {
  it('numbers devices the browser has not named yet', () => {
    expect(choicesFrom([{ deviceId: 'a', label: '' }, { deviceId: 'b', label: 'USB camera' }], 'Camera')).toEqual([
      { deviceId: 'a', label: 'Camera 1' },
      { deviceId: 'b', label: 'USB camera' },
    ])
  })

  it('leaves out an entry with no id, which names nothing that could be chosen', () => {
    // What Safari lists before anything has been allowed.
    expect(choicesFrom([{ deviceId: '', label: '' }], 'Camera')).toEqual([])
  })
})

describe('how a connection reads in the interface', () => {
  it('says what is happening at each stage of connecting', () => {
    expect(statusOf(ConnectionState.Connecting)).toBe('connecting')
    expect(statusOf(ConnectionState.Connected)).toBe('connected')
    expect(statusOf(ConnectionState.Disconnected)).toBe('idle')
  })

  it('does not call a reconnection a failure', () => {
    // Losing the signalling socket for a moment is ordinary on a train. The
    // bar says "reconnecting", and the person is still in the call — telling
    // them it failed would make them leave and rejoin for nothing.
    expect(statusOf(ConnectionState.Reconnecting)).toBe('reconnecting')
    expect(statusOf(ConnectionState.SignalReconnecting)).toBe('reconnecting')
  })

  it('starts from a state in which nothing is on and nothing is claimed', () => {
    // Said as a property rather than as a copy of the object, so that adding
    // something a person can do in a call does not mean editing this test.
    // What matters is that the interface starts at rest.
    expect(IDLE_STATE.status).toBe('idle')
    expect(IDLE_STATE.people.size).toBe(0)

    const switchedOn = Object.entries(IDLE_STATE).filter(([, value]) => value === true)
    expect(switchedOn).toEqual([])

    const claimed = Object.entries(IDLE_STATE).filter(
      ([, value]) => Array.isArray(value) && value.length > 0,
    )
    expect(claimed).toEqual([])
  })
})
