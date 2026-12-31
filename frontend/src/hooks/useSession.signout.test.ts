// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'

/**
 * What `startSession` was handed, so a test can play the client's part: the
 * SDK calls these from its sync loop, and a loop that was already processing
 * an answer when the client was stopped still finishes and says so.
 */
interface SessionEvents {
  synced: () => void
  presence: (who: string, state: string) => void
}
const started: SessionEvents[] = []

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
  startSession: vi.fn(async (_session: unknown, events: SessionEvents) => {
    started.push(events)
    return { stopClient: vi.fn(), on: vi.fn(), getDeviceId: () => 'DEVICE' }
  }),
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

vi.mock('../matrix/stores', () => ({
  syncStoreFor: () => undefined,
  openSyncStore: () => Promise.resolve(false),
  forgetStoredData: () => Promise.resolve(true),
}))

vi.mock('../matrix/forgottenDevice', () => ({
  serverHasDeviceKeys: () => Promise.resolve(true),
}))

vi.mock('../matrix/recovery', () => ({
  makeKeyHolder: () => ({ answer: vi.fn(), remember: vi.fn() }),
  recoveryState: () => Promise.resolve({ ready: false }),
  setUpRecovery: vi.fn(),
  unlockRecovery: vi.fn(),
  watchRecovery: () => () => {},
}))

vi.mock('../appConfig', () => ({
  getAppConfig: () => Promise.resolve({ session: { keepSignedIn: false } }),
}))

const { useSession } = await import('./useSession')
const { startSession } = await import('@trapez-project/matrix-core')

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

describe('signing out', () => {
  beforeEach(() => {
    started.length = 0
    vi.mocked(startSession).mockClear()
  })

  it('stays signed out when the stopped client finishes a sync afterwards', async () => {
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    act(() => result.current.logout())
    expect(result.current.loginState).toBe('logged_out')

    // The answer to the sync that was on its way when the person signed out.
    // Found by the browser suite: logging out straight after signing in left
    // the main view on screen, with nobody signed in to it.
    act(() => started[0].synced())

    expect(result.current.loginState).toBe('logged_out')
    expect(result.current.currentUserId).toBeNull()
  })

  it('keeps no presence from a session that has ended', async () => {
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    act(() => result.current.logout())
    act(() => started[0].presence('@bob:example.org', 'online'))

    expect(result.current.presence).toEqual({})
  })

  it('drops a client that finishes starting after the sign-out', async () => {
    const stopClient = vi.fn()
    let finish: (client: unknown) => void = () => {}
    vi.mocked(startSession).mockImplementationOnce(
      () => new Promise((resolve) => { finish = resolve as (client: unknown) => void }),
    )
    const { result } = renderSession()
    await waitFor(() => expect(startSession).toHaveBeenCalled())

    act(() => result.current.logout())
    await act(async () => finish({ stopClient, on: vi.fn(), getDeviceId: () => 'DEVICE' }))

    expect(stopClient).toHaveBeenCalled()
    expect(result.current.loginState).toBe('logged_out')
    expect(result.current.currentUserId).toBeNull()
  })

  it('deletes what this account kept in this browser: the text of messages still waiting, and the devices chosen for calls', async () => {
    localStorage.setItem('trapez.scheduled.v1:@alice:example.org', '{}')
    localStorage.setItem('trapez.call.devices.v1:@alice:example.org', '{"microphoneId":"headset","cameraId":null}')
    localStorage.setItem('trapez.call.devices.v1:@bob:example.org', '{"microphoneId":"headset","cameraId":null}')
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    act(() => result.current.logout())

    expect(localStorage.getItem('trapez.scheduled.v1:@alice:example.org')).toBeNull()
    expect(localStorage.getItem('trapez.call.devices.v1:@alice:example.org')).toBeNull()
    // Somebody else who uses this browser keeps theirs.
    expect(localStorage.getItem('trapez.call.devices.v1:@bob:example.org')).not.toBeNull()
    localStorage.clear()
  })

  it('still shows the session while it lasts', async () => {
    const { result } = renderSession()
    await waitFor(() => expect(result.current.loginState).toBe('logged_in'))

    act(() => started[0].presence('@bob:example.org', 'online'))
    act(() => started[0].synced())

    expect(result.current.loginState).toBe('logged_in')
    expect(result.current.presence).toEqual({ '@bob:example.org': 'online' })
  })
})
