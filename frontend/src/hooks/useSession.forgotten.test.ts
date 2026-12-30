// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'

/**
 * A browser that remembers a device the server has forgotten.
 *
 * Found on the test instance after a wipe: a phone that had never signed out
 * came back as its old device, the server made a new device under that id
 * with no keys, and what the phone kept from the old server — rooms, and keys
 * nobody could encrypt to — stayed. The fix then was clearing the site's data
 * by hand. These tests are about the order: the question is asked before
 * anything is opened, and only a clear "no" deletes anything.
 */

const order: string[] = []
let hasKeys: boolean | null = true
let deleted = true

vi.mock('@trapez-project/matrix-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@trapez-project/matrix-core')>()),
  forgetAbandonedToken: vi.fn(),
  loadIdentity: () => ({
    homeserver: 'https://matrix.example.org',
    userId: '@alice:example.org',
    deviceId: 'DEVICE',
  }),
  clearIdentity: vi.fn(),
  endSession: vi.fn(),
  getOwnProfile: () => Promise.resolve({ displayName: 'Alice', avatarUrl: null }),
  startSession: vi.fn(
    async (_session: unknown, _events: unknown, options: { beforeSync: (client: unknown) => Promise<void> }) => {
      order.push('startSession')
      await options.beforeSync({})
      return { stopClient: vi.fn(), on: vi.fn(), getDeviceId: () => 'DEVICE' }
    },
  ),
}))

vi.mock('../matrix/sessionWorker', () => ({
  PLACEHOLDER_TOKEN: 'placeholder',
  sessionWorkerMessage: (problem: string) => problem,
  startSessionWorker: () => Promise.resolve(null),
  ensureSessionWorker: () => Promise.resolve(null),
  configureSessionWorker: () => Promise.resolve({ signedIn: true }),
  forgetSessionWorker: vi.fn(),
  onSessionLost: () => () => {},
}))

vi.mock('../matrix/forgottenDevice', () => ({
  serverHasDeviceKeys: vi.fn(async () => {
    order.push('ask')
    return hasKeys
  }),
}))

vi.mock('../matrix/stores', () => ({
  // Built before the client, opened after it: see `syncStoreFor`.
  syncStoreFor: vi.fn(() => {
    order.push('store')
    return {}
  }),
  openSyncStore: vi.fn(async () => {
    order.push('open')
    return true
  }),
  forgetStoredData: vi.fn(async () => {
    order.push('forget')
    return deleted
  }),
}))

vi.mock('../matrix/crypto', () => ({
  pageCanEncrypt: () => true,
  startCrypto: vi.fn(async () => {
    order.push('crypto')
    return null
  }),
}))

vi.mock('../matrix/recovery', () => ({
  makeKeyHolder: () => ({ answer: vi.fn(), remember: vi.fn() }),
  recoveryState: () => Promise.resolve({ ready: false }),
  setUpRecovery: vi.fn(),
  unlockRecovery: vi.fn(),
  watchRecovery: () => () => {},
}))

vi.mock('../appConfig', () => ({
  getAppConfig: () => Promise.resolve({ session: { keepSignedIn: true } }),
}))

const { useSession } = await import('./useSession')
const { forgetStoredData } = await import('../matrix/stores')

function renderSession() {
  const clientRef = { current: null as MatrixClient | null }
  const callbacks = {
    onSynced: vi.fn(),
    onSignedOut: vi.fn(),
    onRoomActivity: vi.fn(),
    onFederatedInvite: vi.fn(),
    onInvitationAccepted: vi.fn(),
  }
  return renderHook(() => useSession(clientRef, callbacks))
}

describe('a device the server has forgotten', () => {
  beforeEach(() => {
    order.length = 0
    hasKeys = true
    deleted = true
    vi.mocked(forgetStoredData).mockClear()
  })

  it('keeps everything when the server still has the keys', async () => {
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    expect(order).toEqual(['ask', 'store', 'startSession', 'open', 'crypto'])
    expect(forgetStoredData).not.toHaveBeenCalled()
  })

  it('forgets what this browser kept before opening any of it', async () => {
    hasKeys = false
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    expect(order).toEqual(['ask', 'forget', 'store', 'startSession', 'open', 'crypto'])
    expect(forgetStoredData).toHaveBeenCalledWith('@alice:example.org')
    expect(result.current.cryptoProblem).toBeNull()
  })

  it('deletes nothing when the server could not be asked', async () => {
    hasKeys = null
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    expect(forgetStoredData).not.toHaveBeenCalled()
  })

  it('opens neither store while another tab still holds them, and says encryption did not start', async () => {
    // Opening a database that is waiting to be deleted waits with it, for as
    // long as the other tab holds on. Better a session without them, and a
    // clean start on the next one.
    hasKeys = false
    deleted = false
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    expect(order).toEqual(['ask', 'forget', 'startSession'])
    await waitFor(() => expect(result.current.cryptoProblem).toBe('failed'))
  })
})
