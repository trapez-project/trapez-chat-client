import { describe, expect, it } from 'vitest'
import { deviceToReuse } from './useSession'

/**
 * Which device to sign in as.
 *
 * Signing in again is now the ordinary way a session resumes — the token
 * lives in a service worker and is written down nowhere — so it has to cost
 * a password and nothing else. Reusing the device id is what keeps it that
 * cheap: the device keeps its encryption keys, its verification and its place
 * in everyone else's device list.
 */
const IDENTITY = {
  homeserver: 'https://matrix.example.org',
  userId: '@alice:example.org',
  deviceId: 'DEVICE1',
}

describe('deviceToReuse', () => {
  it('reuses the device when the same person signs in again', () => {
    expect(deviceToReuse(IDENTITY, 'https://matrix.example.org', 'alice')).toBe('DEVICE1')
  })

  it('does not mind how the name was typed', () => {
    expect(deviceToReuse(IDENTITY, 'https://matrix.example.org', 'ALICE')).toBe('DEVICE1')
    expect(deviceToReuse(IDENTITY, 'https://matrix.example.org', '@alice:example.org'))
      .toBe('DEVICE1')
  })

  it('gives somebody else their own device', () => {
    // The one that must not go wrong. A shared device id would hand the new
    // person the previous one's place in every room they are both in.
    expect(deviceToReuse(IDENTITY, 'https://matrix.example.org', 'bob')).toBeUndefined()
  })

  it('gives a different server its own device', () => {
    expect(deviceToReuse(IDENTITY, 'https://other.example.org', 'alice')).toBeUndefined()
  })

  it('has nothing to reuse on a browser that has never been used', () => {
    expect(deviceToReuse(null, 'https://matrix.example.org', 'alice')).toBeUndefined()
  })
})
