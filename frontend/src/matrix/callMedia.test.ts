import { describe, expect, it } from 'vitest'
import { ConnectionState } from 'livekit-client'
import { IDLE_STATE, statusOf } from './callMedia'

// The rest of this module wraps LiveKit's `Room` and is covered by the browser
// suite; see the note in vitest.config.ts. What is ours is the translation
// from a connection state into something a person can read, and the state the
// interface starts from.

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

  it('starts from a state that shows no call and claims no microphone', () => {
    expect(IDLE_STATE).toEqual({
      status: 'idle',
      muted: false,
      people: new Map(),
      microphones: [],
      microphoneId: null,
      audioBlocked: false,
    })
  })
})
